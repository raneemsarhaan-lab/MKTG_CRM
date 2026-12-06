# UI contract: sorting and saved views (ClickUp way)

The look follows `design/037-sorting-saved-views.html` (✅ approved 6 Dec 2026). The `data-*` hooks are used by the running-app check.

## 1. Sort button (`SortControl`)

| Part | Hook | Behaviour |
|---|---|---|
| Toolbar button | `[data-sort-control]`; a count badge `[data-sort-count]` when there are rules | Opens the popover (a bottom sheet on phones) |
| Rule row *n* | `[data-sort-rule="n"]`: field `select[data-sort-by]`, direction `select[data-sort-dir]` (Ascending/Descending), remove `[data-sort-remove]`, drag handle `[data-sort-grip]` | Changes apply at once |
| Add | `[data-sort-add]` "+ Add sort" | Up to 5 rules |
| Clear | `[data-sort-clear]` | Removes all rules |

**Fields**: grouped as Standard, then Custom fields (those switched on for the Space or brand). The list is the same in every view.

**Where it appears**:
- Board toolbar (it replaces SortMenu);
- List;
- Sheet (Content-look and linked tabs);
- Calendar (order inside a day and in "No date");
- My tasks;
- brand pages;
- every saved view.

**Sheets**: a column's "Sort A→Z / Z→A" adds or replaces a rule for that field. The Custom sort dialog stays for sheet-only columns and colour sorts.

## 2. Save view button (`SaveViewButton`)

| State | Hook | Shows |
|---|---|---|
| No unsaved change | (hidden) | — |
| Unsaved change, may save | `[data-save-view]`, split button | Click saves. ▾ opens `[data-save-view-menu]`: `[data-menu-item="save"]` Save view · `[data-menu-item="saveNew"]` Save as new view · `[data-menu-item="revert"]` Revert changes |
| Unsaved change, view protected and not allowed | `[data-save-new]` "Save as new view" + `[data-revert]` "Revert" | — |
| My tasks built-in tabs | (hidden; changes save for you automatically) | — |

**Save as new view** opens `[data-save-new-dialog]`: Name, and a Private switch `[data-private]` that starts on.

**Toasts**: `views.saved` "View saved" and `views.protectedNote` "This view is protected. Save as a new view instead."

## 3. View tab ⋯ menu (`ViewHost`)

Rename · Duplicate · `[data-menu-item="private"]` Private view (switch) · `[data-menu-item="protect"]` Protect view (switch) · Set as default view · Pin view · Delete view.

- **Switches**: each is shown only to those allowed (research R4). Otherwise it shows disabled, with the reason as its tooltip.
- **Making a shared view private**: opens `[data-private-confirm]`, which shows how many people use the view.
- **A protected tab**: shows 🔒 after its name (`[data-view-protected]`).

**"+ View"**: Name, Type, and a Private switch (off by default, as in ClickUp).

## 4. Space settings › Views

Default sort is the Board's saved sort: the same setting. It is edited as sort rules.

## 5. Strings (new keys, EN | AR)

| Key | EN | AR |
|---|---|---|
| `sort.button` | Sort | الترتيب |
| `sort.add` | + Add sort | + إضافة ترتيب |
| `sort.clear` | Clear | مسح |
| `sort.asc` / `sort.desc` | Ascending / Descending | تصاعدي / تنازلي |
| `sort.standard` / `sort.custom` | Standard / Custom fields | الحقول الأساسية / الحقول المخصّصة |
| `sort.key.{due,publish,start,priority,stage,name,brand,assignee,type,theme,created,updated}` | Due date, Publishing date, Start date, Priority, Stage, Name, Brand, Assignee, Type, Theme, Date created, Date updated | تاريخ التسليم، تاريخ النشر، تاريخ البدء، الأولوية، المرحلة، الاسم، العلامة، المسؤول، النوع، المحور، تاريخ الإنشاء، تاريخ التحديث |
| `views.saveView` | Save view | حفظ العرض |
| `views.saveNew` | Save as new view | حفظ كعرض جديد |
| `views.revert` | Revert changes | التراجع عن التغييرات |
| `views.saveHint` | Everyone who uses this view sees the change | يرى التغيير كل من يستخدم هذا العرض |
| `views.saveNewHint` | Keep the original; make a new one | احتفظ بالأصل وأنشئ عرضًا جديدًا |
| `views.private` | Private view | عرض خاص |
| `views.privateHint` | Only you see it | تراه أنت فقط |
| `views.protect` | Protect view | حماية العرض |
| `views.protectHint` | Only admins, superusers and its creator can change it | لا يغيّره إلا المشرفون ومنشئه |
| `views.protectedNote` | This view is protected. Save as a new view instead. | هذا العرض محمي. احفظه كعرض جديد. |
| `views.privateConfirm` | Make {name} private? {n, plural, =0 {Nobody else uses it.} one {# person uses it now.} other {# people use it now.}} | جعل {name} خاصًا؟ … |
| `views.saved` | View saved | تم حفظ العرض |
