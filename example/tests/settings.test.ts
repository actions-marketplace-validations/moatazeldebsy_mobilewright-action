import { test, expect } from '@mobilewright/test';

test('settings app opens', async ({ screen }, testInfo) => {
  const label = testInfo.project.name === 'ios' ? 'General' : /Network|Connected devices/;
  await expect(screen.getByText(label).first()).toBeVisible();
});
