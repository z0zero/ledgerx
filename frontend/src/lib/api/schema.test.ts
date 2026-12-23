import type { ClientPathsWithMethod, MethodResponse } from "openapi-fetch";
import { expectTypeOf, it } from "vitest";
import type { api } from "@/lib/api/client";
import type { TransactionFilter } from "@/lib/api/queries";
import type { components, paths } from "@/lib/api/schema";
import type {
  ActivityItem,
  Page,
  Problem,
  ReconciliationReport,
  Scenario,
  Session,
  SimulationPreview,
  SimulationRequest,
  SimulationRun,
  SimulationRunSummary,
  SystemMetrics,
  Transaction,
  UserProfile,
  Wallet,
  WalletList,
  WalletTransaction,
} from "@/lib/api/types";

/*
 * types.ts is written by hand and schema.d.ts is generated from the backend. These comparisons run in the compiler:
 * `npm run typecheck` fails in the line of the endpoint where the two no longer say the same.
 */

type Api = typeof api;
type Get<Path extends ClientPathsWithMethod<Api, "get">> = MethodResponse<Api, "get", Path>;
type Post<Path extends ClientPathsWithMethod<Api, "post">> = MethodResponse<Api, "post", Path>;

it("describes the answers like the backend does", () => {
  expectTypeOf<Post<"/api/v1/auth/demo">>().toEqualTypeOf<Session>();
  expectTypeOf<Post<"/api/v1/auth/register">>().toEqualTypeOf<Session>();
  expectTypeOf<Post<"/api/v1/auth/login">>().toEqualTypeOf<Session>();
  expectTypeOf<Post<"/api/v1/auth/refresh">>().toEqualTypeOf<Session>();
  expectTypeOf<Get<"/api/v1/me">>().toEqualTypeOf<UserProfile>();

  expectTypeOf<Get<"/api/v1/wallets">>().toEqualTypeOf<WalletList>();
  expectTypeOf<Post<"/api/v1/wallets">>().toEqualTypeOf<Wallet>();
  expectTypeOf<Get<"/api/v1/wallets/{id}">>().toEqualTypeOf<Wallet>();
  expectTypeOf<Get<"/api/v1/wallets/{id}/transactions">>().toEqualTypeOf<Page<WalletTransaction>>();
  expectTypeOf<Post<"/api/v1/wallets/{id}/top-ups">>().toEqualTypeOf<Transaction>();
  expectTypeOf<Post<"/api/v1/transfers">>().toEqualTypeOf<Transaction>();

  expectTypeOf<Get<"/api/v1/ledger/transactions">>().toEqualTypeOf<Page<Transaction>>();
  expectTypeOf<Get<"/api/v1/ledger/transactions/{id}">>().toEqualTypeOf<Transaction>();
  expectTypeOf<Get<"/api/v1/ledger/reconciliation">>().toEqualTypeOf<ReconciliationReport>();
  expectTypeOf<Get<"/api/v1/activity">>().toEqualTypeOf<{ items: ActivityItem[] }>();

  expectTypeOf<Post<"/api/v1/sandbox/reset">>().toEqualTypeOf<WalletList>();
  expectTypeOf<Get<"/api/v1/sandbox/scenarios">>().toEqualTypeOf<{ scenarios: Scenario[] }>();
  expectTypeOf<Post<"/api/v1/sandbox/simulations/preview">>().toEqualTypeOf<SimulationPreview>();
  expectTypeOf<Post<"/api/v1/sandbox/simulations">>().toEqualTypeOf<SimulationRun>();
  expectTypeOf<Get<"/api/v1/sandbox/simulations">>().toEqualTypeOf<{ runs: SimulationRunSummary[] }>();
  expectTypeOf<Get<"/api/v1/sandbox/simulations/{id}">>().toEqualTypeOf<SimulationRun>();
  expectTypeOf<Get<"/api/v1/system/metrics">>().toEqualTypeOf<SystemMetrics>();

  expectTypeOf<components["schemas"]["Problem"]>().toEqualTypeOf<Problem>();
});

it("sends what the backend accepts", () => {
  type Body<Path extends "/api/v1/sandbox/simulations" | "/api/v1/sandbox/simulations/preview"> =
    paths[Path]["post"]["requestBody"]["content"]["application/json"];
  type Search = NonNullable<paths["/api/v1/ledger/transactions"]["get"]["parameters"]["query"]>;

  // A setting may be null or left out, both keep the default. The application only leaves them out.
  expectTypeOf<SimulationRequest>().toExtend<Body<"/api/v1/sandbox/simulations">>();
  expectTypeOf<SimulationRequest>().toExtend<Body<"/api/v1/sandbox/simulations/preview">>();
  expectTypeOf<keyof SimulationRequest["config"]>().toEqualTypeOf<
    keyof Body<"/api/v1/sandbox/simulations">["config"]
  >();
  expectTypeOf<TransactionFilter>().toEqualTypeOf<Search>();
});
