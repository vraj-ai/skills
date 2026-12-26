// Commit a dependency-first branch only once its entire root resolves.
// A valid sibling of a missing dependency is not itself an install request.
export function resolveClosure(skillsByName, rootNames) {
  const resolved = new Set();
  const errors = [];
  const broken = new Set();

  function visit(name, stack, branch) {
    if (resolved.has(name) || branch.has(name)) return true;
    if (broken.has(name)) return false;
    if (stack.includes(name)) {
      errors.push({ cycle: [...stack.slice(stack.indexOf(name)), name] });
      return false;
    }
    const skill = skillsByName.get(name);
    if (!skill) {
      errors.push({ missing: name });
      broken.add(name);
      return false;
    }
    const nextStack = [...stack, name];
    let ok = true;
    for (const dep of skill.dependencies) {
      if (!visit(dep, nextStack, branch)) ok = false;
    }
    if (ok) branch.add(name);
    else broken.add(name);
    return ok;
  }

  for (const root of rootNames) {
    const branch = new Set();
    if (visit(root, [], branch)) {
      for (const name of branch) resolved.add(name);
    }
  }
  return { order: [...resolved], errors };
}

export function dependencyMessage(err) {
  return err.cycle
    ? `dependency cycle detected: ${err.cycle.join(' -> ')}`
    : `unknown dependency "${err.missing}" referenced`;
}
