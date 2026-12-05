export type Decision = 'approve' | 'decline';

export class HumanApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly getToken: () => Promise<string>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  /** Approves or declines a one-tap action. Errors carry the API's error code. */
  async decideApproval(approvalId: string, decision: Decision): Promise<{ status: string }> {
    const res = await this.fetchImpl(
      `${this.baseUrl}/human-api/approvals/${encodeURIComponent(approvalId)}/decide`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await this.getToken()}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ decision }),
      },
    );
    const data = (await res.json()) as {
      status?: string;
      error?: { code: string; message: string };
    };
    if (!res.ok) {
      throw new Error(
        data.error?.message ?? `Request failed (${data.error?.code ?? String(res.status)})`,
      );
    }
    return { status: data.status ?? decision };
  }
}
