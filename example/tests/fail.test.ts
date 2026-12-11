import { test, expect } from '@mobilewright/test';

// Only runs in the action's self-test, to prove failures fail the job.
// Skipped at file level so it doesn't connect to a device when not needed.
test.skip(!process.env.EXPECT_FAIL, 'set EXPECT_FAIL=1 to run');

test('deliberately fails', async ({ screen }) => {
  await expect(screen.getByText('This text does not exist'), 'deliberate failure').toBeVisible({ timeout: 2_000 });
});
