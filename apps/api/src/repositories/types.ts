import type {
  Agent,
  DashboardStats,
  EventRow,
  MerchantDetail,
  NewStand,
  PaymentMethod,
  ProvisionRequest,
  Stand,
  StandOverview,
} from '@tapreview/shared';

export interface Repository {
  findStand(standId: string): Promise<Stand | null>;
  recordEvents(rows: readonly EventRow[]): Promise<void>;
}

export interface StandListOptions {
  readonly isBound?: boolean;
  readonly order: 'id' | 'recently_assigned';
  readonly limit?: number;
}

export interface AddStandsResult {
  readonly added: readonly string[];
  readonly skipped: readonly string[];
}

export interface AuthIdentity {
  readonly userId: string;
  readonly email: string;
}

export interface AdminRepository {
  /** The agent profile for a signed-in user, or null when the user is not an agent. */
  findAgent(identity: AuthIdentity): Promise<Agent | null>;
  getDashboardStats(): Promise<DashboardStats>;
  listStands(options: StandListOptions): Promise<StandOverview[]>;
  listVaultStandIds(): Promise<string[]>;
  getMerchant(merchantId: string): Promise<MerchantDetail | null>;
  /** Creates the merchant, binds the stand (only if still in the vault) and creates the setup invoice, atomically. */
  provisionMerchant(request: ProvisionRequest): Promise<string>;
  /** Idempotent: an invoice that is already paid keeps its original method and date. */
  recordSetupPayment(merchantId: string, method: PaymentMethod, paidAt: Date): Promise<void>;
  reopenSetupInvoice(merchantId: string): Promise<void>;
  setMerchantStatus(merchantId: string, status: 'active' | 'paused', at: Date): Promise<void>;
  /** Idempotent: deploying an already deployed stand is a no-op. */
  markStandDeployed(standId: string, at: Date): Promise<void>;
  markNfcEncoded(standId: string): Promise<void>;
  addStands(stands: readonly NewStand[]): Promise<AddStandsResult>;
}

export interface AuthSession {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresInSeconds: number;
}

export interface AuthProvider {
  /** Null when the credentials are wrong. Throws RepositoryUnavailableError when the provider is down. */
  signIn(email: string, password: string): Promise<AuthSession | null>;
  refresh(refreshToken: string): Promise<AuthSession | null>;
  /** The user behind a valid access token, or null. */
  verify(accessToken: string): Promise<AuthIdentity | null>;
  /** Revokes the session behind the access token, including its refresh token. */
  signOut(accessToken: string): Promise<void>;
}

/** Storage is unreachable or timed out; the same request may succeed if retried. */
export class RepositoryUnavailableError extends Error {
  override readonly name = 'RepositoryUnavailableError';
}

/** Storage refused the data (constraint or invalid value); retrying the same request will never succeed. */
export class RepositoryRejectedError extends Error {
  override readonly name = 'RepositoryRejectedError';
}

/** The stand is not in a state that allows this change (already bound, retired, still in the vault). */
export class StandNotAvailableError extends Error {
  override readonly name = 'StandNotAvailableError';
}

export class EntityNotFoundError extends Error {
  override readonly name = 'EntityNotFoundError';
}
