import { NextRequest, NextResponse } from 'next/server';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const cleanCode = (code || '').trim().toUpperCase();
  const redirectUrl = new URL(`/?ref=${encodeURIComponent(cleanCode)}`, request.url);
  const response = NextResponse.redirect(redirectUrl, 302);

  if (cleanCode) {
    response.cookies.set('am_ref', cleanCode, {
      maxAge: 30 * 24 * 60 * 60,
      path: '/',
      sameSite: 'lax',
      httpOnly: false,
    });
  }

  return response;
}
