import type { WalletHolding } from '@/services/tapcheck-api'

type HoldingPrice = Pick<WalletHolding, 'priceUsd' | 'valueUsd'>

export function hasHoldingPrice(holding: HoldingPrice): boolean {
  return [holding.priceUsd, holding.valueUsd].some(
    (amount) => typeof amount === 'number' && Number.isFinite(amount) && amount > 0,
  )
}

export function walletHoldingsView<T extends HoldingPrice>(holdings: readonly T[], hideUnpriced: boolean) {
  const priced = holdings.filter(hasHoldingPrice)
  return { holdings: hideUnpriced ? priced : holdings, unpricedCount: holdings.length - priced.length }
}

export function walletHoldingIdentity(holding: Pick<WalletHolding, 'name' | 'symbol' | 'address'>) {
  const unknown = (value: string) => !value.trim() || /^token$/i.test(value.trim())
  const mint =
    holding.address.length >= 12 ? `${holding.address.slice(0, 5)}...${holding.address.slice(-4)}` : holding.address
  return {
    symbol: unknown(holding.symbol) ? 'Unknown token' : holding.symbol,
    meta: unknown(holding.name) ? (mint ? `Mint ${mint}` : 'Mint unavailable') : holding.name,
  }
}
