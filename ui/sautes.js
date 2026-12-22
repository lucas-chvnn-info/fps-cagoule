// Optimisations appliquées par l'app mais qui ne sont plus actives : une mise à jour de Windows ou un nouveau
// pilote les a remises à zéro.

/** `ignores` : identifiants que l'utilisateur ne veut plus voir, ou que Windows refuse de garder */
export function sautes(tweaks, ignores = []) {
  // La zone risquée se réactive à la main, un réglage à la fois
  return tweaks.filter((t) => t.annulable && t.disponible && !t.actif && !t.attente && t.niveau !== 'risque' && !ignores.includes(t.id));
}

/** Après une remise : ceux qui n'ont pas tenu ne seront plus proposés, ceux qui marchent sont de nouveau surveillés */
export function apresRemise(ignores, tentes, tweaks) {
  const rates = tentes.filter((id) => tweaks.some((t) => t.id === id && t.disponible && !t.actif && !t.attente));
  return [...new Set([...ignores.filter((id) => !tentes.includes(id)), ...rates])];
}
