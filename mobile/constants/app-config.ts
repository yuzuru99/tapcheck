import type { DappIdentity } from '@solana-mobile/seeker-connect-react-native'
import {
  createSolanaDevnet,
  createSolanaMainnet,
  SolanaCluster,
} from '@wallet-ui/react-native-kit'

export class AppConfig {
  static identity: DappIdentity = {
    name: 'TapCheck',
    uri: 'https://tapcheck-api.pages.dev',
  }

  static networks: SolanaCluster[] = [
    createSolanaDevnet({ url: 'https://api.devnet.solana.com' }),
    createSolanaMainnet({ url: 'https://api.mainnet-beta.solana.com' }),
  ]

  static apiBaseUrl: string =
    (process.env.EXPO_PUBLIC_API_URL ?? 'https://tapcheck-api.pages.dev').replace(/\/+$/, '')

  // Public active Solana address for read-only PnL demo preview when judge's Fake Wallet is empty
  static sampleActiveWallet = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg'
}
