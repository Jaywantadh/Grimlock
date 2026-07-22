import chalk from 'chalk';
import type { ActivityEvent } from '../core/types.js';

export function printPretty(event: ActivityEvent): void {
  const time = new Date().toLocaleTimeString();

  switch (event.type) {
    case 'navigation': {
      const badge = chalk.bgCyan.black.bold(' NAVIGATED ');
      console.log(
        chalk.gray(`[${time}]`),
        badge,
        chalk.white('Opened webpage:'),
        chalk.cyan.bold(event.url),
        chalk.gray(`(Tab #${event.pageId})`)
      );
      break;
    }
    case 'click': {
      const badge = chalk.bgGreen.black.bold(' CLICKED ');
      let detail = '';
      if (event.text && event.href) {
        detail = `${chalk.white.bold(`"${event.text}"`)} ${chalk.gray('link ->')} ${chalk.blue.underline(event.href)}`;
      } else if (event.text) {
        detail = `${chalk.white.bold(`"${event.text}"`)} ${chalk.gray(`(<${event.tag.toLowerCase()}> element)`)}`;
      } else if (event.href) {
        detail = `${chalk.gray('link ->')} ${chalk.blue.underline(event.href)} ${chalk.gray(`(<${event.tag.toLowerCase()}> element)`)}`;
      } else {
        detail = `${chalk.gray(`<${event.tag.toLowerCase()}> element at (x: ${event.x}, y: ${event.y})`)}`;
      }
      console.log(chalk.gray(`[${time}]`), badge, detail);
      break;
    }
    case 'redirect': {
      const badge = chalk.bgYellow.black.bold(' REDIRECT ');
      console.log(
        chalk.gray(`[${time}]`),
        badge,
        chalk.yellow(`(${event.status})`),
        chalk.gray(event.from),
        chalk.white('->'),
        chalk.yellow(event.to)
      );
      break;
    }
    case 'tab-open': {
      const badge = chalk.bgMagenta.black.bold(' NEW TAB ');
      console.log(
        chalk.gray(`[${time}]`),
        badge,
        chalk.white(`Opened browser tab`),
        chalk.magenta(`#${event.pageId}`),
        chalk.gray(event.url)
      );
      break;
    }
    case 'tab-close': {
      const badge = chalk.bgRed.white.bold(' CLOSE TAB ');
      console.log(
        chalk.gray(`[${time}]`),
        badge,
        chalk.white(`Closed browser tab`),
        chalk.red(`#${event.pageId}`),
        chalk.gray(event.url)
      );
      break;
    }
    case 'screenshot': {
      const badge = chalk.bgBlue.black.bold(' SNAPSHOT ');
      const savedPct = Math.round((1 - event.compressedBytes / event.originalBytes) * 100);
      console.log(
        chalk.gray(`[${time}]`),
        badge,
        chalk.white('Captured page screenshot'),
        chalk.gray(`${(event.originalBytes / 1024).toFixed(0)}KB -> ${(event.compressedBytes / 1024).toFixed(0)}KB`),
        chalk.cyan(`(-${savedPct}%, ${event.compressMs}ms)`)
      );
      break;
    }
    case 'session': {
      const badge = chalk.bgWhite.black.bold(' SESSION ');
      console.log(chalk.gray(`[${time}]`), badge, chalk.bold.white(event.message));
      break;
    }
  }
}
