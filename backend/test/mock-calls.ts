/** Un mock dont on relit les appels : `jest.fn()` comme `jest.spyOn()`. */
interface WithCalls {
  mock: { calls: unknown[][] };
}

/**
 * L'argument reçu par un mock, par défaut le premier du premier appel.
 *
 * `mock.calls` est typé `any`, donc une faute de frappe dans un champ relu
 * passerait à la compilation. Ici la valeur est `unknown` : le test dit avec
 * `as` la forme qu'il attend.
 */
export function callArg(mock: WithCalls, call = 0, arg = 0): unknown {
  return mock.mock.calls[call][arg];
}
