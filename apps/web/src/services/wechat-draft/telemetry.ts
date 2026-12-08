import { bucketCount } from '@/utils/telemetry'

export function draftTelemetry(input: { ok: boolean, images: number, wxErrcode?: number }) {
  const props: Record<string, string | number | boolean> = {
    ok: input.ok,
    images: bucketCount(input.images, [0, 1, 3, 10, 40]),
  }
  if (input.wxErrcode != null)
    props.wxErrcode = input.wxErrcode
  return props
}
