import { expect, test as base } from '@playwright/test';

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: async ({ page }, use) => {
    const errors: string[] = [];
    const onConsole = (msg: { type(): string; text(): string }) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    };
    const onPageError = (err: Error) => {
      errors.push(`pageerror: ${err.message}`);
    };

    page.on('console', onConsole);
    page.on('pageerror', onPageError);

    await use(errors);

    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    expect(errors, `Unexpected browser errors:\n${errors.join('\n')}`).toEqual([]);
  },
});

export { expect };
