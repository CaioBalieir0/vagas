export class NextDataReader {
  read<T>(html: string, source: string): T {
    const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (!match) {
      throw new Error(`${source} page does not include __NEXT_DATA__ jobs payload`);
    }
    return JSON.parse(match[1]) as T;
  }
}
