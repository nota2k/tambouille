import { vi } from 'vitest';

/**
 * Lance la fonction `main` d'un script de reprise comme le ferait la ligne de
 * commande, et rend ce qu'on en verrait : ce qui s'affiche et le code de sortie.
 */
export async function lancerScript(
  main: () => Promise<void>,
  argv: string[],
): Promise<{ sortie: string; erreurs: string; code: number }> {
  const argvAvant = process.argv;
  const codeAvant = process.exitCode;
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  process.argv = ['node', 'script', ...argv];
  process.exitCode = undefined;
  try {
    await main();
    return {
      sortie: log.mock.calls.flat().join('\n'),
      erreurs: error.mock.calls.flat().join('\n'),
      code: Number(process.exitCode ?? 0),
    };
  } finally {
    process.argv = argvAvant;
    // Sans cela, un script qui signale un échec ferait échouer Vitest lui-même.
    process.exitCode = codeAvant;
    log.mockRestore();
    error.mockRestore();
  }
}
