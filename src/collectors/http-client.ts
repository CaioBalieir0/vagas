export class HttpError extends Error {
  constructor(readonly response: Response, context: string) {
    super(`HTTP ${response.status} ${response.statusText} - ${context}`);
  }
}

export class HttpClient {
  async request(url: string, init?: RequestInit, context = url): Promise<Response> {
    const response = await fetch(url, init);
    if (!response.ok) {
      throw new HttpError(response, context);
    }
    return response;
  }
}
