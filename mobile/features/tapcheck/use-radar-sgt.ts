import { useEffect, useState } from 'react'
import { fetchWalletSentinel } from '@/services/tapcheck-api'

export function useRadarSgt(address: string | undefined, refreshNonce: number): boolean {
  const [verified, setVerified] = useState<{ address: string; refreshNonce: number } | null>(null)

  useEffect(() => {
    setVerified(null)
    if (!address) return

    let active = true
    void fetchWalletSentinel(address)
      .then((result) => {
        if (active && result.address === address && result.seeker?.hasGenesisToken === true) {
          setVerified({ address, refreshNonce })
        }
      })
      .catch(() => {
        // The Standard limit stays in effect when verification is unavailable.
      })
    return () => {
      active = false
    }
  }, [address, refreshNonce])

  return verified !== null && verified.address === address && verified.refreshNonce === refreshNonce
}
