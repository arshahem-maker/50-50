import { HumanApiClient } from '../human-api';

describe('HumanApiClient.decideApproval', () => {
  it('sends the decision with the bearer token to the decide route', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ status: 'approved' }), { status: 200 });
    }) as unknown as typeof fetch;
    const client = new HumanApiClient('https://x.test/functions/v1', async () => 'tok', fake);
    const r = await client.decideApproval('ap-1', 'approve');
    expect(r.status).toBe('approved');
    expect(calls[0]!.url).toBe('https://x.test/functions/v1/human-api/approvals/ap-1/decide');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ decision: 'approve' });
  });

  it('surfaces the API error message', async () => {
    const fake = (async () =>
      new Response(
        JSON.stringify({ error: { code: 'MANDATE_NOT_ACTIVE', message: 'Approval is expired' } }),
        { status: 409 },
      )) as unknown as typeof fetch;
    const client = new HumanApiClient('https://x.test', async () => 'tok', fake);
    await expect(client.decideApproval('ap-1', 'decline')).rejects.toThrow('Approval is expired');
  });
});
