import { readSwitch } from './switch';

// Read on every request. Boss OS checks the x-posting-switch header here, and the
// partner link component on the guide pages reads the same header.
export const dynamic = 'force-dynamic';

export async function GET() {
  const state = await readSwitch();
  return Response.json({ switch: state }, { headers: { 'x-posting-switch': state, 'cache-control': 'no-store' } });
}
