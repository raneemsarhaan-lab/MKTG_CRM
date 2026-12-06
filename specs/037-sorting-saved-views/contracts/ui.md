# UI contract: sorting and views for everyone or just me

The look follows `design/037-sorting-saved-views.html` once the owner approves it. The `data-*` hooks are used by the running-app check.

## 1. Sort control (`SortControl`)

| Part | Hook | Behaviour |
|---|---|---|
| Button in the view toolbar | `[data-sort-control]`, text = current sort ("Due date ↑") | Opens the popover (a bottom sheet on phones) |
| Sort by | `select[data-sort-by="0"]`, grouped Standard / Custom fields | Keys from `src/lib/sort.ts`, plus custom fields switched on for the Space or brand |
| Direction | `button[data-sort-dir="0"]` ↑/↓ | Toggles asc/desc; arrows mirror in RTL |
| Then by | `button[data-sort-add]`, then `select[data-sort-by="1"]` and `button[data-sort-dir="1"]`; `[data-sort-remove="1"]` | Optional second key |
| Urgent first | `[data-sort-urgent]` switch | Default on |
| Reset | `[data-sort-reset]` | Clears Mine for the sort; disabled when Mine has no sort |

**Where it shows**:
- Board toolbar (replaces SortMenu);
- List toolbar;
- Calendar ("No date" list and order inside a day);
- My tasks (List and Board);
- brand page views;
- the `ViewHost` config bar for every saved view type.

**On sheets**: the toolbar's Sort & Filter → Custom sort… opens today's SortDialog, plus a `[data-sort-everyone]` checkbox "For everyone" shown only to admins and superusers. The column header's Sort A→Z / Z→A sets Mine.

**Not on**: blank spreadsheet tabs, which keep today's row reordering.

## 2. Your changes bar (`ViewChangesBar`)

| State | Hook | Shows |
|---|---|---|
| Mine differs from Everyone | `[data-view-changes]` | "Your changes" + `[data-view-reset]` Reset + `[data-view-share]` Save for everyone (only when allowed) |
| No Mine | (hidden) | — |
| After Save for everyone | toast `viewChanges.saved` | "Saved for everyone" |
| Refused | toast `viewChanges.notAllowed` | |

**Where it sits**: under the view tabs on Space and brand pages, at the top of the sheet's toolbar row on sheets, and nowhere on My tasks.

## 3. Saved view menu (`ViewHost` tab ⋯)

| Item | Hook | Shown to |
|---|---|---|
| Share with everyone… | `[data-menu-item="share"]` | owner of a personal view |
| Make it only mine… | `[data-menu-item="unshare"]` | creator, admin or superuser of a shared view |
| Duplicate… | `[data-menu-item="duplicate"]` | everyone; asks Only me / Everyone (`[data-dup-who]`) |

The confirm `[data-share-confirm]` states who will see the view, and for "only mine" how many people use it now.

## 4. Space settings › Views

"Default sort" is the Board's sort for everyone, the same setting as Save for everyone on the Board. It offers the full sort (key, direction, Then by).

## 5. Strings (new keys, EN | AR)

| Key | EN | AR |
|---|---|---|
| `sort.button` | Sort: {label} | الترتيب: {label} |
| `sort.by` | Sort by | ترتيب حسب |
| `sort.thenBy` | Then by | ثم حسب |
| `sort.add` | + Then by | + ثم حسب |
| `sort.asc` / `sort.desc` | Ascending / Descending | تصاعدي / تنازلي |
| `sort.urgentFirst` | Urgent first | العاجل أولًا |
| `sort.reset` | Reset to the view's sort | العودة إلى ترتيب العرض |
| `sort.standard` / `sort.custom` | Standard / Custom fields | الحقول الأساسية / الحقول المخصّصة |
| `sort.key.{due,publish,start,priority,stage,name,brand,assignee,type,theme,created,updated}` | Due date, Publishing date, Start date, Priority, Stage, Name, Brand, Assignee, Type, Theme, Created, Last updated | تاريخ التسليم، تاريخ النشر، تاريخ البدء، الأولوية، المرحلة، الاسم، العلامة، المسؤول، النوع، المحور، تاريخ الإنشاء، آخر تحديث |
| `viewChanges.yours` | Your changes | تغييراتك |
| `viewChanges.reset` | Reset | إعادة ضبط |
| `viewChanges.share` | Save for everyone | حفظ للجميع |
| `viewChanges.saved` | Saved for everyone | تم الحفظ للجميع |
| `viewChanges.notAllowed` | Only admins and superusers can save this view for everyone | يمكن للمشرفين فقط حفظ هذا العرض للجميع |
| `views.share` / `views.unshare` | Share with everyone… / Make it only mine… | مشاركة مع الجميع… / اجعله لي فقط… |
| `views.shareConfirm` | Everyone who can open this page will see {name}. | سيرى {name} كل من يمكنه فتح هذه الصفحة. |
| `views.unshareConfirm` | {name} will be only yours. {n, plural, =0 {Nobody else uses it.} one {# person uses it now.} other {# people use it now.}} | سيكون {name} لك فقط. … |
| `views.dupWho` | Who sees the copy | من يرى النسخة |

The Arabic terms follow today's `ar.json`: المحور for theme, المسؤول for assignee, العلامة for brand.
