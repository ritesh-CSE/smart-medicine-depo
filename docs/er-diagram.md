# Entity-Relationship Diagram

Source of truth: [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma).
Additional CHECK constraints live in the initial migration
(`backend/prisma/migrations/20261204000000_init/migration.sql`):

| Table | Constraint |
|---|---|
| `pharmacy_inventory` | `quantity >= 0`, `price >= 0`, `low_stock_threshold >= 0` |
| `blood_inventory` | `units >= 0` |
| `hospital_beds` | all counts `>= 0` and `occupied_beds + available_beds = total_beds` |
| `shortage_predictions` | `0 <= probability <= 1` |

```mermaid
erDiagram
    users {
        int id PK
        varchar email UK
        varchar password_hash
        enum role "USER | PHARMACY_OWNER | HOSPITAL_OPERATOR | BLOOD_BANK_OPERATOR | ADMIN"
        boolean is_active
        datetime last_login_at
    }
    pharmacies {
        int id PK
        int owner_id FK
        varchar license_number UK
        double latitude
        double longitude
        enum status "PENDING | APPROVED | REJECTED | SUSPENDED"
        int reviewed_by_id FK
        boolean location_verified
        boolean is_demo
    }
    hospitals {
        int id PK
        int operator_id FK
        varchar registration_number UK
        double latitude
        double longitude
        boolean has_emergency_dept
        enum status
        int reviewed_by_id FK
    }
    blood_banks {
        int id PK
        int operator_id FK
        int hospital_id FK "nullable"
        varchar license_number UK
        double latitude
        double longitude
        enum status
        int reviewed_by_id FK
    }
    medicine_categories {
        int id PK
        varchar name UK
    }
    medicines {
        int id PK
        varchar name
        varchar generic_name
        varchar brand_name
        int category_id FK
        enum dosage_form
        varchar strength
        varchar manufacturer
        boolean requires_prescription
        boolean is_rare
    }
    pharmacy_inventory {
        int id PK
        int pharmacy_id FK
        int medicine_id FK
        int quantity
        decimal price
        varchar batch_number
        date expiry_date
        boolean is_available
        int low_stock_threshold
        datetime last_verified_at
        int updated_by_id FK
    }
    inventory_history {
        int id PK
        int inventory_id FK
        int pharmacy_id FK
        int medicine_id FK
        enum change_type
        int previous_quantity
        int new_quantity
        decimal previous_price
        decimal new_price
        int changed_by_id FK
    }
    blood_inventory {
        int id PK
        int blood_bank_id FK
        enum blood_group "A_POS ... O_NEG"
        int units
        datetime last_verified_at
        int updated_by_id FK
    }
    blood_inventory_history {
        int id PK
        int blood_inventory_id FK
        int previous_units
        int new_units
        int changed_by_id FK
    }
    bed_categories {
        int id PK
        varchar name UK
        int sort_order
    }
    hospital_beds {
        int id PK
        int hospital_id FK
        int category_id FK
        int total_beds
        int occupied_beds
        int available_beds
        datetime last_updated_at
        int updated_by_id FK
    }
    hospital_bed_history {
        int id PK
        int hospital_bed_id FK
        int previous_total
        int previous_occupied
        int previous_available
        int new_total
        int new_occupied
        int new_available
        int changed_by_id FK
    }
    medicine_search_logs {
        int id PK
        int user_id FK "nullable"
        int medicine_id FK "nullable"
        varchar query
        enum search_type "STANDARD | RARE"
        int results_count
    }
    medicine_demand_history {
        int id PK
        int pharmacy_id FK
        int medicine_id FK
        date date
        int opening_stock
        int units_demanded
        int units_sold
        int restock_quantity
        int closing_stock
        int search_count
        boolean stockout
        boolean is_synthetic
    }
    shortage_predictions {
        int id PK
        int medicine_id FK
        int pharmacy_id FK "nullable"
        enum risk_level "LOW | MEDIUM | HIGH"
        double probability
        int forecast_window_days
        enum restock_urgency
        json contributing_factors
        varchar model_version
        int requested_by_id FK
    }
    favorites {
        int id PK
        int user_id FK
        int pharmacy_id FK
    }
    notifications {
        int id PK
        int user_id FK
        enum type
        varchar title
        boolean is_read
    }
    audit_logs {
        int id PK
        int actor_id FK "nullable"
        varchar action
        varchar entity_type
        varchar entity_id
        json details
    }

    users ||--o{ pharmacies : owns
    users ||--o{ hospitals : operates
    users ||--o{ blood_banks : operates
    users |o--o{ pharmacies : reviews
    users |o--o{ hospitals : reviews
    users |o--o{ blood_banks : reviews
    hospitals |o--o{ blood_banks : "attached to"

    medicine_categories ||--o{ medicines : classifies
    pharmacies ||--o{ pharmacy_inventory : stocks
    medicines ||--o{ pharmacy_inventory : "stocked as"
    pharmacy_inventory |o--o{ inventory_history : "changes logged in"
    users |o--o{ pharmacy_inventory : "last updated"
    users |o--o{ inventory_history : "changed by"

    blood_banks ||--o{ blood_inventory : holds
    blood_inventory ||--o{ blood_inventory_history : "changes logged in"
    users |o--o{ blood_inventory_history : "changed by"

    hospitals ||--o{ hospital_beds : has
    bed_categories ||--o{ hospital_beds : categorises
    hospital_beds ||--o{ hospital_bed_history : "changes logged in"
    users |o--o{ hospital_bed_history : "changed by"

    users |o--o{ medicine_search_logs : searches
    medicines |o--o{ medicine_search_logs : "searched for"
    pharmacies ||--o{ medicine_demand_history : records
    medicines ||--o{ medicine_demand_history : "demand of"
    medicines ||--o{ shortage_predictions : "predicted for"
    pharmacies |o--o{ shortage_predictions : "scoped to"
    users |o--o{ shortage_predictions : requests

    users ||--o{ favorites : saves
    pharmacies ||--o{ favorites : "saved as"
    users ||--o{ notifications : receives
    users |o--o{ audit_logs : performs
```

## Referential actions

| Relationship | On delete |
|---|---|
| Facility → owner/operator (`users`) | **RESTRICT**: users are deactivated, not deleted |
| Facility → reviewer (`users`) | SET NULL |
| Inventory / blood inventory / beds → facility | CASCADE |
| Inventory → medicine | **RESTRICT**: a stocked medicine cannot be deleted |
| History rows → parent stock row | CASCADE (blood, beds) / SET NULL (pharmacy inventory, keeps the audit trail) |
| Favourites, notifications → user | CASCADE |
| Audit logs, search logs → user | SET NULL |
