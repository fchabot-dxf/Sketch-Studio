// packages/core/dimension-names.js - TASK 1063: THE automatic names of the dimensions (O22, docs/PARAMETERS-DESIGN.md), moved verbatim from
// #core/parameters.js (which re-exports them: its callers are unchanged). A LEAF (TASK 1066: it imports nothing): #core/offset.js and
// #core/pattern.js, ENTRIES of #core/constraint-registry.js, name their new dimensions / pattern values with it, and #core/parameters.js reads
// the registry, so the entries must not import parameters.js (the cycle registry -> offset -> parameters -> registry:
// tests/constraint-registry-1056.test.js checks they do not). TASK 1066: a type's VALUE slots are its entry's (`values.slots`, read through the
// registry), so this leaf reads none: a record's value names are its stored `names` ({ slot: name }, only its declared slots: #core/pattern.js
// patternConstraintRecord), and the naming of a record's values takes the slots to name (#core/pattern-values.js namePatternValues gives them).

export const AUTO_NAME_PREFIX = 'd';                  // O22  the automatic dimension name is prefix + number; the number is (highest existing dN) + 1,
                                                      //      derived from the constraints, nothing stored, so a number may be reused after the highest is deleted

// nextDimensionName(constraints, parameters) → 'd' + (highest dN among the constraints' names, their pattern values' names and the parameters'
// names + 1)  (O22). TASK 709: `parameters` (the document's list) holds the KEPT values of deleted dimensions (O10): a new dimension never takes one.
export function nextDimensionName(constraints, parameters = []) {
  let highest = 0;
  const re = new RegExp(`^${AUTO_NAME_PREFIX}(\\d+)$`);
  const see = (name) => { const m = typeof name === 'string' ? re.exec(name) : null; if (m) highest = Math.max(highest, parseInt(m[1], 10)); };
  for (const p of parameters || []) if (p) see(p.name);
  for (const c of constraints || []) {
    if (!c) continue;
    see(c.name);
    if (c.names) for (const name of Object.values(c.names)) see(name); // TASK 1066: its values' names (the record keeps only its declared slots)
  }
  return `${AUTO_NAME_PREFIX}${highest + 1}`;
}
/**
 * TASK 694: give every value of the pattern `c` that has no name the next automatic one (O22), in declared order (Fusion's: quantity one / two,
 * distance one / two; quantity, total angle). `constraints` = the document's (with or without `c`). The ONE naming of pattern values: a new
 * pattern (#core/pattern.js applyPattern), a loaded document's patterns saved before task 694 (#core/document.js, after every constraint is
 * loaded, so a name is never one a later constraint of the file carries) and a pasted pattern (#ui/clipboard.js). `parameters` = the document's
 * list (task 709: a kept value's name is taken). → the names given.
 * TASK 1066: `slots` = c's declared values (its entry's values.slots: #core/pattern-values.js namePatternValues, or the pattern module's own).
 */
export function nameValueSlots(constraints, c, slots, parameters = []) {
  const given = [];
  const all = (constraints || []).includes(c) ? constraints : [...(constraints || []), c];
  for (const s of slots) {
    if (c.names && c.names[s.slot]) continue;
    const name = nextDimensionName(all, parameters);
    c.names = { ...(c.names || {}), [s.slot]: name };
    given.push(name);
  }
  return given;
}
