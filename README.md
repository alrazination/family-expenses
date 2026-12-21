# Family Expenses

**App link:** <https://alrazination.github.io/family-expenses/> (live once GitHub Pages is turned on, see step 3)

A family expense and budget tracker that works on phones and in the browser. It installs on the home screen like an app and saves everything to your own Google Sheet.

- **Events** (for example *Wedding 2027*) have one total budget. You can see the total cost, how much each person paid and what is left in each category.
- **Ongoing groups** (for example *Razin personal*) have a monthly budget for petrol, electricity, groceries and so on.
- **Pending** expenses (money promised but not paid yet) count against the budget, so you see real commitments.
- **Money pools and loans:** family members (or outside sources, such as relatives) put money into a shared pool, and anyone can borrow from it and pay it back. Loans between family members, and money lent to or borrowed from people outside the family, are tracked too, so you always see who owes whom.
- Works offline. Changes made without internet are saved on the phone and sent to the sheet when you're back online.
- The family passcode is entered **once per phone**. After that the app opens straight away.

You can try it first with **Try it with demo data** on the welcome screen.

---

## Setup (about 10 minutes)

### 1. Create the Google Sheet and the script

1. Go to <https://sheets.new> to create a blank Google Sheet. Name it **Family Expenses**. Use only **one** sheet: delete any extra copies, so you don't end up with two.
2. **In that sheet**, open **Extensions → Apps Script**. Don't create the script at script.google.com: it has to be attached to the sheet.
3. Delete everything in `Code.gs` and paste in the whole contents of [`apps-script/Code.gs`](apps-script/Code.gs).
4. Near the top, change `'change-me'` to your family passcode:
   ```js
   const FAMILY_PASSCODE = 'your-family-passcode';
   ```
5. Click **Save** (the disk icon).
6. In the toolbar, the dropdown next to **Run** must show **`setup`**. It often starts on another function, so pick `setup` from the list. Then click **Run**.
   Google asks for permission: choose your account, then **Advanced → Go to project (unsafe) → Allow**. This is your own script, so it is safe. Google only warns because the script isn't published.
7. Go back to the sheet. You should see a message "Family Expenses is set up", and the tabs *Members, Groups, Categories, Expenses* and *Settings*.

If you skip step 6, the sheet sets itself up the first time the app connects. After a reload, the sheet also has a **Family Expenses → Set up / repair sheet** menu.

### 2. Publish the script as a web app

1. In Apps Script, click **Deploy → New deployment**.
2. Click the gear icon next to "Select type" and choose **Web app**.
3. Set:
   - **Execute as:** Me
   - **Who has access:** Anyone

   The passcode still protects your data. Only the script can read the sheet.
4. Click **Deploy** and copy the **Web app URL**. It ends in `/exec`.
5. **Check it:** open that URL in your browser. You should see `"setup_done":true` and `"passcode_set":true`. If you see a Google sign-in page instead, set *Who has access* to **Anyone**. If it says the script "is not attached to a Google Sheet", redo step 1.2.

> **Every time you edit `Code.gs`** (including changing the passcode), go to **Deploy → Manage deployments → ✎ Edit → Version: New version → Deploy**, so the same URL runs the new code.

### 3. Put the app online (free, with GitHub Pages)

The code is already in <https://github.com/alrazination/family-expenses>.

1. In the repository, go to **Settings → Pages → Build and deployment → Source: Deploy from a branch**, choose `main` and `/ (root)`, then click **Save**.
2. After a minute the app is live at <https://alrazination.github.io/family-expenses/>.

Any static host works, such as Netlify or Cloudflare Pages. It must use **https**, because installing the app needs it.

### 4. On each phone

1. Open the app link.
2. Paste the **Web app URL**, enter the **family passcode**, then tap **Connect**.
3. Choose who you are (Abdullah, Razin or Razeen). This becomes the default "Paid by" on that phone.
4. Install it:
   - **Android (Chrome):** menu ⋮ → **Install app** (or **Add to Home screen**)
   - **iPhone (Safari):** Share button → **Add to Home Screen**

---

## Using it

| To… | Go to |
|---|---|
| Add an expense | The big **+** button |
| See an event's total, who paid what, and what's left per category | **Budgets** → tap the event |
| Set or change budgets, or add categories | **Budgets** → tap a group → tap a category, or **+ Add** |
| Create a new event or group | **Budgets** → **+ New event or group** |
| See each person's spending this month, and what they owe or are owed | **People** |
| Put money into a pool, borrow, repay or take money out | **Money** → **+ Record money** (or the **+** button while on Money) |
| See a pool's balance, who put in how much and who still owes it | **Money** → tap the pool |
| Pay an expense out of a pool | When adding the expense, choose the pool under **Paid from** (or on the pool's page, **+ Pay an expense from this pool**) |
| See who owes whom between family members | **Money** → *Between family members* (tap **Record repayment** to settle) |
| Record money you lent to someone outside the family | **Money** → **+ We lent money to someone** (or **Borrow** → *Someone else*) |
| See how much outside people owe us, and to whom | **Money** → *Others owe us* (and *We owe others*, if any) |
| Create a new pool | **Money** → **+ New pool** |
| Search or filter all expenses | **Expenses** |
| Add or remove family members, change currency | **Settings** (gear icon) |

Colours: **green** means within budget, **amber** means 80% or more used, **red** means over budget. The home screen lists every category that needs attention.

A group, category or person that already has expenses can't be deleted, so nothing goes missing from the totals. Close an event instead (edit the group and set *Status: Closed*).

You can also look at or edit the data directly in the Google Sheet. Deleted expenses stay in the sheet with `deleted = TRUE`, so nothing is ever lost.

### How Money works

| Entry | Example | Effect |
|---|---|---|
| **Put into pool** | Abdullah puts ₹50,000 into *Family pool*, or choose *Someone else* and type "Relatives" | Pool balance goes up |
| **Borrow** | Razin borrows ₹10,000 from *Family pool*, or from Abdullah | Pool balance goes down; Razin now owes it |
| **Repay** | Razin pays back ₹4,000 to the pool or person they borrowed from | What Razin owes goes down |
| **Lend outside the family** | Razin lends ₹15,000 to Ali: **Borrow**, *Who is borrowing* → *Someone else* → "Ali", *Borrowing from* → Razin | Ali now owes Razin; shows under *Others owe us* |
| **Outside repayment** | Ali pays back ₹5,000: tap **Record repayment** next to Ali | What Ali owes goes down |
| **Expense paid from a pool** | Tent hire ₹12,000, *Paid from* → Family pool | Pool balance goes down once the expense is *Paid* (a *Pending* one shows as upcoming). In *Who paid*, it counts under the pool, not the person |
| **Take out** | ₹20,000 taken out of the pool to pay for something | Pool balance goes down; nobody owes it back |

Loans between two people are netted: if Razin borrowed ₹10,000 from Abdullah and Abdullah later borrowed ₹3,000 from Razin, the app shows "Razin owes Abdullah ₹7,000". All entries are stored in the sheet's **Money** tab and pools in the **Pools** tab.

Names of outside people are matched regardless of capital letters ("ali" and "Ali" are the same person). The form suggests names you've used before.

## Updating to a new version

**App:** nothing to do. Phones pick up the new version the next time the app is opened, after a quick automatic reload.

**Google script:** from script version 3, the script is general-purpose storage. When the app saves a new kind of record or a new field, the script creates the tab or column itself, so **new app features don't need a script update**. If you are on an older version, Settings shows a yellow note. Update once:

1. Open your sheet → **Extensions → Apps Script**, replace all the code with the new [`apps-script/Code.gs`](apps-script/Code.gs), put your passcode back in, and click **Save**.
2. Go to **Deploy → Manage deployments → ✎ Edit → Version: New version → Deploy**. The URL stays the same.

To check which version is running, open the Web App URL: it shows `"version": 3`.

## Files

```
index.html             app page
app.css                styles (light and dark mode, mobile first, sidebar on wide screens)
js/app.js              screens and forms
js/calc.js             budget maths
js/money.js            pools, loans and who owes whom
js/store.js            local copy of the data and the offline save queue
js/api.js              talks to the Google Sheet (and the demo mode)
sw.js                  offline support (bump VERSION after changing files)
manifest.webmanifest   install settings and icons
apps-script/Code.gs    Google Sheets backend
```

## Planned next (Phase 2)

- Suggestions when something is over budget ("reduce Decoration by ₹50,000 to cover Catering")
- Month-end forecasts for monthly budgets
- CSV export
