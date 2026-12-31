import nodeConsole from 'node:console'

/**
 * happy-dom écrit une pile entière par iframe qu'on lui interdit de charger.
 * C'est l'effet voulu, pas une anomalie, et ce bruit cacherait les vraies.
 *
 * Il écrit dans la console de Node, prise avant que Vitest ne pose la sienne :
 * `onConsoleLog` ne voit donc rien passer, d'où ce filtre à la source.
 */
const write = nodeConsole.error.bind(nodeConsole)
nodeConsole.error = (...args: unknown[]) => {
  if (String(args[0]).includes('Iframe page loading is disabled')) return
  write(...args)
}
