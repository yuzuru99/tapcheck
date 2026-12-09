import { rewriteIncomingSystemPath } from '@/services/native-intent'

export function redirectSystemPath({
  path,
}: {
  path: string
  initial: boolean
}): string {
  try {
    return rewriteIncomingSystemPath(path)
  } catch {
    return '/'
  }
}
