import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.INTERNAL_BACKEND_URL || 'http://127.0.0.1:8000';

async function proxy(req: NextRequest) {
  const targetUrl = `${BACKEND_URL}${req.nextUrl.pathname}${req.nextUrl.search}`;

  const headers = new Headers();
  const contentType = req.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const auth = req.headers.get('authorization');
  if (auth) headers.set('authorization', auth);

  const hasBody = !['GET', 'HEAD'].includes(req.method);
  const body = hasBody ? await req.arrayBuffer() : undefined;

  const res = await fetch(targetUrl, {
    method: req.method,
    headers,
    body,
    redirect: 'follow',
  });

  const resHeaders = new Headers();
  const resContentType = res.headers.get('content-type');
  if (resContentType) resHeaders.set('content-type', resContentType);

  if (res.status === 204) {
    return new NextResponse(null, { status: 204, headers: resHeaders });
  }

  const resBody = await res.arrayBuffer();
  return new NextResponse(resBody, {
    status: res.status,
    headers: resHeaders,
  });
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
