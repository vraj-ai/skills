---
name: vframe
version: 1.0.0
description: Rewrite a rough idea, voice note or spoken request as a precise engineering brief. Teach the technical vocabulary for a symptom, explain tradeoffs and blind spots, or research related fields in depth. Use when the user asks for terminology or a rewrite.
dependencies: []
recommended: true
argument-hint: "[quick | standard | deep] <idea or request>"
license: MIT
---

# Vframe

Start with the user's own words and relevant files or examples. Separate what they observed from what might explain it. Preserve their constraints, voice and intended stopping point. A rewrite alone authorizes no implementation, file changes, dispatch or publication.

Honor an explicit depth. Otherwise choose the lightest treatment that answers the question. Skip the mode menu.

## Quick

For a clear goal or a short rewrite, give the precise term in plain language and a paste-ready request. Omit the lesson if they only want the rewrite.

> “Search keeps showing the result from my last query after the new one arrives.”
>
> This is a stale response. “Keep results tied to the latest search. If I type A, then B, and A finishes last, the screen must still show B.”

## Standard

Use when the symptom has several plausible causes or the choice changes the design. If the symptom is ambiguous, name two or three plausible explanations and the observation that distinguishes them. Explain the useful concepts, the tradeoff that affects the decision and the most consequential blind spot. Say which interpretation the evidence favors. When it cannot decide, make the first check part of the brief. Keep unresolved product choices open.

## Deep

Use for a research request, a full terminology lesson or a problem that needs analogies across fields. Include the Standard analysis.

- Rank 8–12 useful terms by how much they change the design. For each, connect a plain definition to the user's example, a linked example from a real system or paper and a concrete request the term makes possible.
- Compare 2–3 neighboring fields. Explain what transfers, where the analogy fails and which words are worth borrowing.
- Open every cited link and verify the source uses the term as claimed. Omit unverified examples. If access or evidence falls short, state the gap and give the supported subset without padding.

## Finish

End each depth with a self-contained rewrite the user can paste. State the desired behavior and an observable way to tell it worked when applicable. Keep guesses, illustrative numbers and optional design choices out of the requirements. Stop there unless the user also asked for action.
