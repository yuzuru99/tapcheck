import type {
  DappIdentity,
  SeekerSignInPayload,
  SeekerSignInResult,
} from '@solana-mobile/seeker-connect-react-native'
import type { Address, Instruction } from '@solana/kit'
import { Client, createDefaultClient, SolanaCluster } from '@wallet-ui/react-native-kit'
import React, { createContext, PropsWithChildren, useContext, useMemo, useState } from 'react'
import { AppConfig } from '@/constants/app-config'

export interface SeekerWalletAccount {
  address: Address
  label: string
}

export interface SeekerWalletContextValue {
  account?: SeekerWalletAccount
  chain: string
  client: Client
  connect: () => Promise<SeekerWalletAccount>
  disconnect: () => Promise<void>
  identity: DappIdentity
  sendTransactions: (instructions: Instruction[]) => Promise<string>
  signIn: (payload?: SeekerSignInPayload) => Promise<SeekerSignInResult>
  signMessages: (message: Uint8Array) => Promise<Uint8Array>
}

const SeekerWalletContext = createContext<SeekerWalletContextValue>({} as SeekerWalletContextValue)

export function useSeekerWallet() {
  return useContext(SeekerWalletContext)
}

export function SeekerWalletProvider({
  children,
  cluster,
  identity,
}: PropsWithChildren<{ cluster: SolanaCluster; identity: DappIdentity }>) {
  const [account, setAccount] = useState<SeekerWalletAccount | undefined>(undefined)
  const client = useMemo(() => createDefaultClient(cluster), [cluster])

  const value = useMemo<SeekerWalletContextValue>(
    () => ({
      account,
      chain: cluster.id,
      client,
      identity,
      async connect() {
        const demo: SeekerWalletAccount = {
          address: AppConfig.sampleActiveWallet as Address,
          label: 'Web Preview Wallet',
        }
        setAccount(demo)
        return demo
      },
      async disconnect() {
        setAccount(undefined)
      },
      async sendTransactions() {
        throw new Error('Mobile Wallet Adapter signing runs on Android APK (Seeker / Fake Wallet).')
      },
      async signIn() {
        throw new Error('Seeker Sign-In runs on Android APK.')
      },
      async signMessages() {
        throw new Error('Seeker message signing runs on Android APK.')
      },
    }),
    [account, client, cluster.id, identity],
  )

  return <SeekerWalletContext.Provider value={value}>{children}</SeekerWalletContext.Provider>
}
