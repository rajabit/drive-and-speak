import { createHmac } from 'node:crypto'
import { isIPv6 } from 'node:net'

/**
 * The caller's address. Anyone can send X-Forwarded-For, so only the entries our
 * own proxies added count: the Nth from the end, with N proxies in front.
 */
export function clientAddress(
  socketAddress: string,
  forwardedFor: string | undefined,
  trustedProxyHops: number,
): string {
  if (trustedProxyHops === 0 || !forwardedFor) return socketAddress
  const chain = forwardedFor.split(',').map((part) => part.trim())
  return chain[chain.length - trustedProxyHops] || socketAddress
}

/** One home or phone holds a whole IPv6 /64, so that is what gets counted. */
function network(address: string): string {
  if (!isIPv6(address)) return address
  if (address.startsWith('::ffff:') && address.includes('.')) return address.slice(7)
  const [head = '', tail] = address.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right]
  return groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(':')
}

/** Addresses are personal data: only this keyed hash is ever stored. */
export const addressKey = (secret: string, address: string) =>
  createHmac('sha256', secret)
    .update(`address:${network(address)}`)
    .digest('base64url')
    .slice(0, 22)
