/** Skill ids to insert and delete to move from `original` to `selected` (both Sets of ids). */
export function diffSkills(original, selected) {
  return {
    toAdd: [...selected].filter((id) => !original.has(id)),
    toRemove: [...original].filter((id) => !selected.has(id)),
  };
}
