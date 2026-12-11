import { test, expect } from '@mobilewright/test';

test('settings app opens', async ({ screen }, testInfo) => {
  const label = testInfo.project.name.endsWith('ios') ? 'General' : /Network|Connected devices|Connections|Wi-Fi/;
  await expect(screen.getByText(label).first()).toBeVisible();
});
