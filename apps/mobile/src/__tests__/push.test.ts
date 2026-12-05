import { approvalIdFromNotification } from '../push';

describe('approvalIdFromNotification', () => {
  it('extracts the approval id from the deep link', () => {
    expect(approvalIdFromNotification('agentwallet://approvals/1e37893d-c988-4320-8a09-0efabbe72781')).toBe(
      '1e37893d-c988-4320-8a09-0efabbe72781',
    );
  });

  it('ignores other links and malformed ids', () => {
    expect(approvalIdFromNotification('https://example.com')).toBeNull();
    expect(approvalIdFromNotification('agentwallet://approvals/not-a-uuid')).toBeNull();
    expect(approvalIdFromNotification(undefined)).toBeNull();
  });
});
