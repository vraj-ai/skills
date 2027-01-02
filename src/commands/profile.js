import { readConfig, writeConfig } from '../config.js';

// Planning only. The host supplies current capabilities and enforces permissions.
const roles = ['worker', 'reviewer', 'advisor'];
const tiers = ['lean', 'guided'];
const modelId = value => typeof value === 'string' && /^[\w][\w./:@+-]{0,159}$/.test(value);

// Smaller, fast, or local models benefit from explicit ordered steps and checklists;
// frontier models perform better with short judgment files and mechanical checks.
const GUIDED_MODEL_HINT = /(?:^|[^a-z])(?:deepseek|flash|mini|nano|lite|haiku|small|sol|local|qwen|llama|mistral|gemma)(?:$|[^a-z])/i;
const LEAN_MODEL_HINT = /(?:^|[^a-z])(?:opus|astra|neon|sonnet|gpt-6\.3|gpt-5|grok-4|o3|o4)(?:$|[^a-z])/i;

function fields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('expected a JSON object');
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw Error(`unknown field: ${key}`);
  }
}

function checkHost(host) {
  fields(host, ['slots', 'models', 'highEffort']);
  const { slots = 0, models = [], highEffort = [] } = host;
  if (!Number.isSafeInteger(slots) || slots < 0) throw Error('invalid available child slots');
  if (!Array.isArray(models) || !models.every(modelId) ||
      !Array.isArray(highEffort) || !highEffort.every(id => models.includes(id))) {
    throw Error('list available model IDs and their highEffort subset');
  }
}

export function checkGuidance(guidance) {
  fields(guidance, ['defaultTier', 'models']);
  if (guidance.defaultTier !== undefined && !tiers.includes(guidance.defaultTier)) {
    throw Error(`choose defaultTier from ${tiers.join(', ')}`);
  }
  if (guidance.models !== undefined) {
    if (!guidance.models || typeof guidance.models !== 'object' || Array.isArray(guidance.models)) {
      throw Error('models must be an object keyed by model ID');
    }
    for (const [id, entry] of Object.entries(guidance.models)) {
      if (!modelId(id)) throw Error(`invalid guidance model ID: ${id}`);
      fields(entry, ['tier', 'notes']);
      if (!tiers.includes(entry.tier)) throw Error(`choose tier for ${id} from ${tiers.join(', ')}`);
      if (entry.notes !== undefined) {
        if (!Array.isArray(entry.notes) || entry.notes.length > 10 ||
            entry.notes.some(n => typeof n !== 'string' || !n.trim() || n.length > 160 || /[\r\n]/.test(n))) {
          throw Error(`notes for ${id} must be up to 10 single-line strings (1–160 chars)`);
        }
      }
    }
  }
}

export function resolveGuidance(model, guidance = null) {
  if (!modelId(model)) throw Error('invalid model ID');
  if (guidance) checkGuidance(guidance);
  const override = guidance?.models && Object.hasOwn(guidance.models, model)
    ? guidance.models[model]
    : null;
  if (override) {
    return {
      model,
      tier: override.tier,
      source: 'override',
      notes: override.notes ? [...override.notes] : [],
    };
  }
  if (GUIDED_MODEL_HINT.test(model)) {
    return { model, tier: 'guided', source: 'heuristic', notes: [] };
  }
  if (LEAN_MODEL_HINT.test(model)) {
    return { model, tier: 'lean', source: 'heuristic', notes: [] };
  }
  return {
    model,
    tier: guidance?.defaultTier ?? 'lean',
    source: 'default',
    notes: [],
  };
}

function checkPreferences(prefs, host) {
  fields(prefs, ['mode', 'maxAgents', 'highEffort', 'allow', ...roles]);
  if (!['ask', 'solo', 'auto'].includes(prefs.mode)) throw Error('choose ask, solo or auto');
  const bound = roles.filter(role => Object.hasOwn(prefs, role));
  if (prefs.mode === 'solo' || (prefs.mode === 'ask' && !bound.length)) {
    fields(prefs, ['mode']);
    return;
  }
  if (!bound.length) throw Error('auto needs at least one role binding');
  if (!Number.isInteger(prefs.maxAgents) || prefs.maxAgents < 1 || prefs.maxAgents > 16) {
    throw Error('maxAgents must be 1–16 children, including reviewers and advisors');
  }
  if (prefs.worker && prefs.maxAgents < 2) throw Error('worker teams need at least two child slots');
  if (prefs.allow !== undefined) {
    const valid = {
      C: prefs.advisor || prefs.reviewer,
      D: prefs.worker,
      E: prefs.worker && prefs.reviewer && prefs.maxAgents >= 3,
    };
    if (!Array.isArray(prefs.allow) || !prefs.allow.length ||
        prefs.allow.some(id => !['C', 'D', 'E'].includes(id) || !valid[id])) {
      throw Error('allow must list feasible profiles from C, D and E');
    }
  }
  if (prefs.highEffort !== undefined && typeof prefs.highEffort !== 'boolean') throw Error('invalid highEffort');
  for (const role of bound) {
    if (!modelId(prefs[role])) throw Error(`invalid ${role} model ID`);
    if (host && !host.models?.includes(prefs[role])) throw Error(`${role} model unavailable`);
    if (host && prefs.highEffort && !host.highEffort?.includes(prefs[role])) {
      throw Error(`high effort unavailable for ${role}`);
    }
  }
  if (host && prefs.maxAgents > (host.slots ?? 0)) throw Error('maxAgents exceeds available child slots');
}

// Count only independent, substantial assignments with known owners and tests.
// A difficult decision takes precedence over splitting implementation.
function classify(task) {
  fields(task, ['kind', 'decision', 'risk', 'lanes', 'ambitious']);
  const { kind, decision = 'clear', risk = 'routine', lanes = 0 } = task;
  if (!['answer', 'delivery', 'land', 'snapshot'].includes(kind) ||
      !['clear', 'specialist', 'contested'].includes(decision) ||
      !['routine', 'high'].includes(risk) || !Number.isSafeInteger(lanes) || lanes < 0 ||
      (task.ambitious !== undefined && typeof task.ambitious !== 'boolean')) {
    throw Error('invalid task kind, decision, risk, ambition or independent lane count');
  }
  if (kind === 'snapshot') return ['A', 'Save the current state without delegation.'];
  if (decision === 'contested') return ['C', 'Two independent perspectives can resolve a disputed decision.', { advisor: 2 }];
  if (decision === 'specialist' || (kind === 'answer' && risk === 'high')) return ['C', 'One specialist can resolve a design question.', { advisor: 1 }];
  if (kind === 'delivery' && lanes >= 2) {
    if (risk === 'high' || lanes > 5) {
      return ['E', 'Independent work needs integration and separate review.', { worker: Math.min(lanes, 15), reviewer: 1 }];
    }
    return ['D', 'Independent assignments can be checked separately.', { worker: lanes }];
  }
  if (risk === 'high') return ['C', 'One owner keeps coupled changes together. Review the result independently.', { reviewer: 1 }];
  if (kind === 'answer') return ['A', 'A direct answer completes the request.'];
  return ['B', 'One owner can verify the work and leave a checkpoint.'];
}

function resolveTeam(profile, counts, task, prefs, host, guidance) {
  if (prefs.allow && !prefs.allow.includes(profile)) {
    return { unavailable: `Profile ${profile} is outside the saved choices.` };
  }
  const limit = Math.min(host.slots ?? 0, prefs.maxAgents ?? 16);
  const agents = [];
  for (const [role, wanted] of Object.entries(counts)) {
    const model = prefs[role];
    if (!model && prefs.mode === 'auto') return { unavailable: `No configured ${role}.` };
    if (!host.models?.length || (model && !host.models.includes(model))) {
      return { unavailable: `No verified ${role} model. Check host capabilities.` };
    }
    // E always reserves a reviewer. A council cannot shrink to one advisor.
    const count = role === 'worker' ? Math.min(wanted, limit - (counts.reviewer ?? 0)) : wanted;
    if (count < Math.min(wanted, 2) || count > limit) {
      return { unavailable: 'Insufficient child slots for this profile.' };
    }
    const hard = task.ambitious || task.risk === 'high' || profile === 'E' || role === 'advisor';
    const highModels = host.highEffort ?? [];
    const supportsHigh = model ? highModels.includes(model) : highModels.length > 0;
    if (hard && prefs.highEffort && !supportsHigh) {
      return { unavailable: `High effort unavailable for ${role}.` };
    }
    const useHigh = hard && supportsHigh && (prefs.highEffort ?? prefs.mode === 'ask');
    const effort = useHigh ? 'high' : 'default';
    const binding = model ? { model } : { chooseFrom: useHigh ? highModels : host.models };
    const entry = { role, count, effort, ...binding };
    if (guidance && model) {
      const resolved = resolveGuidance(model, guidance);
      entry.guidance = resolved.tier;
      if (resolved.notes.length) entry.guidanceNotes = resolved.notes;
    }
    agents.push(entry);
  }
  return { profile, agents };
}

export function planProfile(task, prefs = { mode: 'ask' }, host = {}, guidance = null) {
  checkPreferences(prefs);
  checkHost(host);
  if (guidance) checkGuidance(guidance);
  const [recommended, reason, counts] = classify(task);
  const solo = task.kind === 'answer' || task.kind === 'snapshot' ? 'A' : 'B';
  const options = [{ profile: solo, agents: [] }];
  const plan = { recommended, reason, ask: prefs.mode === 'ask' && task.kind !== 'snapshot', options };
  if (prefs.mode === 'solo' || task.kind === 'snapshot') return plan;

  if (counts) {
    const team = resolveTeam(recommended, counts, task, prefs, host, guidance);
    if (team.unavailable) {
      plan.unavailable = team.unavailable;
      plan.ask = true;
    } else {
      options.unshift(team);
    }
  }
  if (plan.ask && recommended === 'A') options.push({ profile: 'B', agents: [] });
  if (plan.ask && solo === 'B' && recommended !== 'C') {
    const review = resolveTeam('C', { reviewer: 1 }, task, prefs, host, guidance);
    if (!review.unavailable) options.push(review);
  }
  return plan;
}

const workflowChoices = {
  planning: ['adaptive', 'direct', 'outline', 'confirm'],
  updates: ['brief', 'detailed'],
  delivery: ['local', 'pr'],
};

function checkWorkflow(workflow) {
  fields(workflow, Object.keys(workflowChoices));
  for (const [key, choices] of Object.entries(workflowChoices)) {
    if (!choices.includes(workflow[key])) throw Error(`choose ${key} from ${choices.join(', ')}`);
  }
}

export async function runProfile(installRoot, args) {
  const [action = 'show', raw, capabilities = '{}'] = args;
  const config = await readConfig(installRoot);
  const { profile = { mode: 'ask' } } = config;
  if (action === 'guidance') {
    const saved = config.guidance ?? { defaultTier: 'lean', models: {} };
    if (args.length === 1) {
      checkGuidance(saved);
      return saved;
    }
    if (raw === 'set' && args.length === 3) {
      const next = JSON.parse(args[2]);
      checkGuidance(next);
      const normalized = {
        defaultTier: next.defaultTier ?? saved.defaultTier ?? 'lean',
        models: next.models !== undefined ? next.models : (saved.models ?? {}),
      };
      await writeConfig(installRoot, { guidance: normalized });
      return normalized;
    }
    if (raw === 'resolve' && args.length === 3) {
      return resolveGuidance(args[2], config.guidance ?? null);
    }
    throw Error('usage: vskills profile guidance [set JSON | resolve MODEL]');
  }
  if (action === 'workflow' && args.length <= 3) {
    // Preserve an existing team when only changing delivery preferences.
    // A temporary lack of slots must not erase a previously approved binding.
    const patch = raw === undefined ? null : JSON.parse(raw);
    if (raw !== undefined) fields(patch, ['workflow', 'profile']);
    const workflow = patch ? patch.workflow : config.workflow;
    if (patch || workflow !== undefined) checkWorkflow(workflow);
    const routing = patch?.profile === undefined ? config.profile : patch.profile;
    if (patch?.profile !== undefined) {
      const host = JSON.parse(capabilities);
      checkHost(host);
      checkPreferences(routing, host);
    } else if (routing !== undefined) {
      checkPreferences(routing);
    }
    if (patch) await writeConfig(installRoot, patch);
    return { workflow: workflow ?? null, profile: routing ?? null };
  }
  if (action === 'show' && args.length <= 1) {
    checkPreferences(profile);
    return profile;
  }
  if (!['set', 'plan'].includes(action) || !raw || args.length > 3) {
    throw Error('usage: vskills profile [show | workflow [SETTINGS [HOST]] | guidance [set JSON | resolve MODEL] | set PREFS [HOST] | plan TASK [HOST]]');
  }
  const host = JSON.parse(capabilities);
  const value = JSON.parse(raw);
  if (action === 'plan') return planProfile(value, profile, host, config.guidance ?? null);
  checkHost(host);
  checkPreferences(value, host);
  await writeConfig(installRoot, { profile: value });
  return value;
}
