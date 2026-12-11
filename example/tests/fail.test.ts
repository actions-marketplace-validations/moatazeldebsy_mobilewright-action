import { test, expect } from '@mobilewright/test';

// Only runs in the action's self-test, to prove failures fail the job.
test('deliberately fails', async ({ screen }) => {
  test.skip(!process.env.EXPECT_FAIL, 'set EXPECT_FAIL=1 to run');
  await expect(screen.getByText('This text does not exist'), 'deliberate failure').toBeVisible({ timeout: 2_000 });
});
