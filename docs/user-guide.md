# User guide

The app shows medicine stock, blood units and bed counts **as reported by the facilities**, with the time of each report. Always phone the facility before travelling. In an emergency, call your local emergency number (112 in India).

## Everyone (no account needed)

| Page | What you can do |
|---|---|
| **Find medicines** (`/search`) | Search by brand, generic name or composition, and filter by category, distance and stock. Each result shows when the pharmacy last confirmed it; stale counts are shown as unconfirmed. Switch between list and map views. |
| **Rare medicines** (`/rare`) | Search for hard-to-find medicines across a wider area. |
| **Nearby** (`/nearby`) | Shows approved pharmacies, hospitals and blood banks around your location or a place you choose. Distances are straight-line distances. |
| **Blood** (`/blood`) | Choose a blood group to see blood banks reporting units of that group. No donor information is stored or shown. |
| **Beds** (`/beds`) | Shows reported free beds by ward (ICU, general, emergency…). A free bed does not guarantee admission. |

## Registered user

* **Saved pharmacies:** save pharmacies and get an in-app notice when one of their medicines comes back into stock.
* **Restock alerts:** ask to be told when a specific medicine is in stock at a pharmacy.
* **Notifications** (bell icon): approval decisions, alerts and admin notices. Notices are in-app only.

## Pharmacy owner

1. **Register a pharmacy** from your dashboard. It stays private until an administrator approves it.
2. **Inventory** (`/owner/inventory`):
   * add medicines, update quantities and prices, and use **Confirm current** when nothing has changed;
   * every change is kept in the history.
3. **Analytics:** see searches, stock-outs and low-stock items.
4. **Shortage risk** (`/owner/predictions`):
   * Click **Estimate all medicines** to have the model estimate the chance of running out within 7 days.
   * Open **Details** to see the indicators behind an estimate and similar past demand patterns.
   * Estimates are guidance, not guarantees. The demo model was trained on synthetic data.

## Hospital operator

* Register hospitals, and optionally a linked blood bank. Each needs approval.
* **Manage beds** (`/operator/beds`):
  * enter total and occupied beds for each ward; the free count is calculated, and occupied beds can never exceed total beds;
  * use **Verify** to confirm unchanged counts. Counts older than 12 hours are shown publicly as unverified.

## Blood bank operator

* **Blood stock** (`/operator/blood`):
  * enter whole units for each of the eight groups, with an optional note;
  * use **Confirm all unchanged** for a quick daily check. Reports older than 24 hours are shown publicly as unverified.

## Administrator

| Page | Purpose |
|---|---|
| **Approvals** | Review pharmacies, hospitals and blood banks: approve, reject (reason required), suspend, reinstate. You can also mark a map location as verified after checking it. |
| **Users** | Activate or deactivate accounts. |
| **Medicines** | Maintain the medicine catalogue. |
| **Predictions** | Model status and metrics, run estimates for all pharmacies, and see medicines at risk across pharmacies. |
| **Audit log** | Read-only record of every important change, with filters. |
| **Broadcast** | Send an in-app notice to everyone or to selected roles. |
