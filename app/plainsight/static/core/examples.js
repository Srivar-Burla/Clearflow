// Starter diagrams shown in the Examples menu. Generated from /examples.
export const EXAMPLES = {
 "architecture": {
  "title": "Service architecture",
  "file": "checkout.mmd",
  "code": "%% plainsight: theme=paper layout=layered\n%% U: icon=lucide:users sub=\"Web and mobile\"\n%% CDN: icon=lucide:globe\n%% GW: icon=lucide:shield-check badge=\"rate limited\"\n%% O: icon=lucide:package badge=Lambda status=ok\n%% P: icon=lucide:credit-card badge=Lambda badge=\"retries:amber\" status=warn\n%% I: icon=lucide:boxes status=ok\n%% Q: icon=logos:kafka-icon\n%% DB: icon=logos:postgresql badge=\"Multi-AZ:blue\"\n%% N: icon=lucide:bell\n%% A: icon=lucide:chart-line\nflowchart LR\n  U[Users] --> CDN[CDN<br>CloudFront]\n  CDN --> GW[API Gateway<br>Auth and routing]\n  subgraph core [Core services]\n    O[Orders]\n    P[Payments]\n    I[Inventory]\n  end\n  GW -->|POST /orders| O\n  GW -->|POST /pay| P\n  O -->|reserve| I\n  O -->|order.created| Q[(Event bus)]\n  P -->|payment.settled| Q\n  Q --> N[Notifications]\n  Q --> A[Analytics]\n  O --> DB[(Orders DB)]\n  P --> DB\n  I --> DB\n"
 },
 "decision": {
  "title": "Decision flow",
  "file": "decision.mmd",
  "code": "flowchart TD\n  A([Order received]) --> B{In stock?}\n  B -->|Yes| C[Reserve items]\n  B -->|No| D[Back-order<br>Notify customer]\n  C --> E{Payment ok?}\n  E -->|Yes| F[Ship]\n  E -->|No| G[Cancel order]\n  D --> H([Done])\n  F --> H\n  G --> H\n"
 },
 "pipeline": {
  "title": "Delivery pipeline",
  "file": "pipeline.mmd",
  "code": "%% plainsight: theme=ink\n%% git: icon=logos:github-icon\n%% ci: icon=logos:github-actions\n%% img: icon=logos:docker-icon badge=ghcr\n%% stg: icon=logos:kubernetes status=ok\n%% prod: icon=logos:kubernetes status=active\nflowchart LR\n  git[Push to main] --> ci[Build and test]\n  ci -->|image| img[Container image]\n  subgraph deploy [Deploy]\n    stg[Staging] -->|smoke tests pass| prod[Production]\n  end\n  img --> stg\n  ci -.->|on failure| alert[Alert the team]\n"
 },
 "sequence": {
  "title": "Sequence (sign-in)",
  "file": "sequence.mmd",
  "code": "sequenceDiagram\n  autonumber\n  participant App\n  participant Auth\n  participant API\n  App->>Auth: Sign in\n  Auth-->>App: Token\n  App->>API: GET /me (Bearer token)\n  API-->>App: 200 OK\n"
 },
 "er": {
  "title": "Data model (ER)",
  "file": "er.mmd",
  "code": "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER ||--|{ LINE_ITEM : contains\n  PRODUCT ||--o{ LINE_ITEM : \"ordered in\"\n  CUSTOMER {\n    uuid id PK\n    string email UK\n    string name\n  }\n  ORDER {\n    uuid id PK\n    uuid customer_id FK\n    date placed_at\n  }\n"
 }
};
