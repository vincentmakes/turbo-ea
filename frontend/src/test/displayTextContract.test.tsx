import { describe, it, expect } from "vitest";
import { displayColumns } from "@/components/grid/displayColumns";
import { displayTextViolations, expectDisplayTextContract } from "./displayTextContract";

interface Row {
  role?: string | null;
  tags?: string[];
  count?: number;
  note?: string;
}

const LABELS: Record<string, string> = { ea_lead: "Enterprise Architect", admin: "Administrator" };
const label = (p: { value?: unknown }) => LABELS[String(p.value)] ?? "";
const Chip = (p: { value?: unknown }) => <span className="chip">{label(p)}</span>;
const ROWS: Row[] = [{ role: "ea_lead", tags: ["ea_lead", "admin"], count: 3, note: "Hello, world" }];

describe("displayTextViolations", () => {
  it("passes a label column whose formatter says what the chip shows", () => {
    const cols = displayColumns([{ field: "role", valueFormatter: label, cellRenderer: Chip }]);
    expect(displayTextViolations(cols, ROWS)).toEqual([]);
  });

  it("fails a column whose renderer shows a label its filter cannot see", () => {
    // The Users grid's Role column before the fix: a key, a chip, no formatter.
    const cols = displayColumns([{ field: "role", cellRenderer: Chip }]);
    expect(displayTextViolations(cols, ROWS)).toEqual([
      'role: the filter reads "ea_lead" but the cell shows "Enterprise Architect"',
    ]);
  });

  it("fails a formatter column that was not passed through displayColumns", () => {
    expect(displayTextViolations([{ field: "role", valueFormatter: label }], ROWS)).toEqual([
      'role: the filter reads "ea_lead" but the cell shows "Enterprise Architect"',
    ]);
  });

  it("checks each value of a joined cell, whatever the chips put between them", () => {
    const list = (p: { value?: unknown }) => ((p.value as string[]) ?? []).map((k) => LABELS[k]);
    const Chips = (p: { value?: unknown }) => (
      <>
        {list(p).map((text) => (
          <span key={text}>{text}</span>
        ))}
      </>
    );
    const joined = (p: { value?: unknown }) => list(p).join(", ");
    const good = displayColumns([{ field: "tags", valueFormatter: joined, cellRenderer: Chips }]);
    expect(displayTextViolations(good, ROWS)).toEqual([]);
    const OneChip = () => <span>Enterprise Architect</span>;
    const bad = displayColumns([{ field: "tags", valueFormatter: joined, cellRenderer: OneChip }]);
    expect(displayTextViolations(bad, ROWS)).toEqual([
      'tags: the filter reads "Enterprise Architect, Administrator" but the cell shows "Enterprise Architect"',
    ]);
  });

  it("lets a decorated cell show more than its filter text, and plain text with a comma in it", () => {
    const Decorated = (p: { value?: unknown }) => (
      <div>
        <span>{label(p)}</span>
        <button>Edit</button>
      </div>
    );
    const cols = displayColumns([
      { field: "role", valueFormatter: label, cellRenderer: Decorated },
      { field: "note", cellRenderer: (p: { value?: unknown }) => <em>{String(p.value)}</em> },
    ]);
    expect(displayTextViolations(cols, ROWS, { decorated: { role: "an Edit button" } })).toEqual([]);
    // Without the entry the button is text the filter cannot find.
    expect(displayTextViolations(cols, ROWS)).toEqual([
      'role: the cell shows "Enterprise ArchitectEdit" but its filter reads only "Enterprise Architect"',
    ]);
  });

  it("fails a cell that shows more than its filter reads, and passes it once the filter reads it all", () => {
    // An extension-drawn cell: "w1 gadgets" over a filter text of "w1".
    const Ext = (p: { data?: Row }) => <span>{p.data?.note} gadgets</span>;
    const rows = [{ note: "w1" }];
    expect(displayTextViolations([{ field: "note", cellRenderer: Ext }], rows)).toEqual([
      'note: the cell shows "w1 gadgets" but its filter reads only "w1"',
    ]);
    const fixed = displayColumns([
      { field: "note", valueFormatter: (p: { value?: unknown }) => `${p.value} gadgets`, cellRenderer: Ext },
    ]);
    expect(displayTextViolations(fixed, rows)).toEqual([]);
  });

  it("compares case-sensitively both ways", () => {
    const Upper = (p: { value?: unknown }) => <span>{String(p.value).toUpperCase()}</span>;
    expect(displayTextViolations([{ field: "note", cellRenderer: Upper }], [{ note: "w1" }])).toEqual([
      'note: the filter reads "w1" but the cell shows "W1"',
    ]);
    const Both = (p: { value?: unknown }) => <span>{String(p.value)} {String(p.value).toUpperCase()}</span>;
    expect(displayTextViolations([{ field: "note", cellRenderer: Both }], [{ note: "w1" }])).toEqual([
      'note: the cell shows "w1 W1" but its filter reads only "w1"',
    ]);
  });

  it("holds a decorated column to the first half: the filter text must still be in the cell", () => {
    const Badge = (p: { value?: unknown }) => (
      <span>
        {label(p)} <b>Imported</b>
      </span>
    );
    const NoName = () => <b>Imported</b>;
    const decorated = { decorated: { role: "an origin chip beside the name" } };
    expect(
      displayTextViolations(displayColumns([{ field: "role", valueFormatter: label, cellRenderer: Badge }]), ROWS, decorated),
    ).toEqual([]);
    expect(
      displayTextViolations(displayColumns([{ field: "role", valueFormatter: label, cellRenderer: NoName }]), ROWS, decorated),
    ).toEqual(['role: the filter reads "Enterprise Architect" but the cell shows "Imported"']);
    // Rule 2 still applies: a blank value showing the chip alone is a violation.
    expect(
      displayTextViolations(
        displayColumns([{ field: "role", valueFormatter: label, cellRenderer: Badge }]),
        [{ role: null }, ...ROWS],
        decorated,
      ),
    ).toContain('role: the cell shows "Imported" but its filter reads nothing');
  });

  it("matches a decorated prefix ending in *, and only that prefix", () => {
    const Badge = (p: { value?: unknown }) => (
      <span>
        {String(p.value)} <b>+2</b>
      </span>
    );
    const cols = [
      { field: "attr_a", cellRenderer: Badge },
      { field: "attr_b", cellRenderer: Badge },
    ];
    const rows = [{ attr_a: "x", attr_b: "y" }];
    expect(displayTextViolations(cols, rows, { decorated: { "attr_*": "an overflow chip" } })).toEqual([]);
    expect(displayTextViolations(cols, rows, { decorated: { "attr_a*": "an overflow chip" } })).toEqual([
      'attr_b: the cell shows "y +2" but its filter reads only "y"',
    ]);
  });

  it("allows only separators and placeholders beyond the filter parts", () => {
    const Plain = (p: { value?: unknown }) => <span>{String(p.value)}</span>;
    const Chips = () => (
      <>
        <span>A</span>
        <span>B</span>
      </>
    );
    const Dotted = () => <span>A · B — C; D – E - F</span>;
    expect(displayTextViolations([{ field: "note", cellRenderer: Plain }], [{ note: "A, B" }])).toEqual([]);
    expect(displayTextViolations([{ colId: "c", valueGetter: () => "A, B", cellRenderer: Chips }], ROWS)).toEqual([]);
    expect(
      displayTextViolations([{ colId: "c", valueGetter: () => "A, B, C, D, E, F", cellRenderer: Dotted }], ROWS),
    ).toEqual([]);
    // A letter left over is not a separator.
    const AndB = () => <span>A and B</span>;
    expect(displayTextViolations([{ colId: "c", valueGetter: () => "A, B", cellRenderer: AndB }], ROWS)).toEqual([
      'c: the cell shows "A and B" but its filter reads only "A, B"',
    ]);
  });

  it("takes the longer of two overlapping parts out first, and every occurrence of a part", () => {
    const Two = () => (
      <>
        <span>Administrator</span>
        <span>Admin</span>
      </>
    );
    // "Admin" taken out first would leave "istrator" behind.
    expect(
      displayTextViolations([{ colId: "c", valueGetter: () => "Admin, Administrator", cellRenderer: Two }], ROWS),
    ).toEqual([]);
    expect(
      displayTextViolations([{ colId: "c", valueGetter: () => "Administrator, Admin", cellRenderer: Two }], ROWS),
    ).toEqual([]);
    const Twice = () => <span>w1 · w1</span>;
    expect(displayTextViolations([{ colId: "c", valueGetter: () => "w1", cellRenderer: Twice }], ROWS)).toEqual([]);
  });

  it("fails a skip or decorated entry that names no column of the grid", () => {
    const cols = displayColumns([{ field: "role", valueFormatter: label, cellRenderer: Chip }]);
    expect(
      displayTextViolations(cols, ROWS, {
        skip: { gone: "a column since removed", "old_*": "a prefix nothing has" },
        decorated: { missing: "a column since removed" },
      }),
    ).toEqual([
      "gone: skip names no column of this grid",
      "old_*: skip names no column of this grid",
      "missing: decorated names no column of this grid",
    ]);
    // An entry that does name a column, by id or by prefix, is not stale.
    expect(displayTextViolations(cols, ROWS, { skip: { "ro*": "prefix" } })).toEqual([]);
    expect(displayTextViolations(cols, ROWS, { skip: { role: "named" } })).toEqual([]);
  });

  it("fails a decorated column whose cells show only their filter text", () => {
    const cols = displayColumns([{ field: "role", valueFormatter: label, cellRenderer: Chip }]);
    expect(displayTextViolations(cols, ROWS, { decorated: { role: "a chip once" } })).toEqual([
      "role: decorated, but its cells show only their filter text — remove the entry",
    ]);
    // One sampled row showing more is enough to keep the entry.
    const Sometimes = (p: { value?: unknown }) => (
      <span>
        {label(p)}
        {p.value === "admin" ? " (you)" : ""}
      </span>
    );
    const some = displayColumns([{ field: "role", valueFormatter: label, cellRenderer: Sometimes }]);
    expect(
      displayTextViolations(some, [...ROWS, { role: "admin" }], { decorated: { role: "a (you) caption" } }),
    ).toEqual([]);
  });

  it("fails a cell that shows text while its filter reads nothing", () => {
    // Compliance's card column before the fix: "Landscape" for a card-less finding.
    const cols = [{ field: "role", cellRenderer: () => <b>Landscape</b> }];
    expect(displayTextViolations(cols, [{ role: null }, ...ROWS])).toContain(
      'role: the cell shows "Landscape" but its filter reads nothing',
    );
  });

  it("accepts an empty cell and a placeholder dash for a blank value", () => {
    const Dash = (p: { value?: unknown }) => <span>{p.value ? String(p.value) : "—"}</span>;
    const Empty = (p: { value?: unknown }) => (p.value ? <span>{String(p.value)}</span> : null);
    const cols = [
      { field: "role", cellRenderer: Dash },
      { field: "note", cellRenderer: Empty },
    ];
    expect(displayTextViolations(cols, [{ role: null, note: "" }, { role: "x", note: "y" }])).toEqual([]);
  });

  it("does not read an icon's glyph name or a hidden element as cell text", () => {
    const Icon = (p: { value?: unknown }) => (
      <span>
        <span className="material-symbols-outlined">person</span>
        <span aria-hidden="true">decoration</span>
        {p.value ? String(p.value) : ""}
      </span>
    );
    const cols = [{ field: "role", cellRenderer: Icon }];
    expect(displayTextViolations(cols, [{ role: null }, { role: "x" }])).toEqual([]);
  });

  it("fails a column no fixture row has a value in, and takes extra rows as samples", () => {
    const cols = displayColumns([{ field: "role", valueFormatter: label, cellRenderer: Chip }]);
    expect(displayTextViolations(cols, [{ role: null }])).toEqual([
      "role: no fixture row has a value in this column — add one, or extraRows",
    ]);
    expect(displayTextViolations(cols, [{ role: null }], { extraRows: [{ role: "admin" }] })).toEqual([]);
  });

  it("leaves out a typed-filter column, a column with neither renderer nor formatter, and a skip", () => {
    const cols = [
      { field: "count", filter: "agNumberColumnFilter", valueFormatter: () => "three" },
      { field: "note" },
      { colId: "actions", cellRenderer: () => <button>Delete</button> },
      { field: "role", cellRenderer: Chip },
      { field: "attr_x", cellRenderer: Chip },
      { field: "tags", cellRenderer: "agCheckboxCellRenderer" },
    ];
    expect(
      displayTextViolations(cols, ROWS, {
        skip: { role: "tested as a failure above", "attr_*": "a prefix", actions: "buttons only" },
      }),
    ).toEqual([]);
    // A skip names its column exactly: "rol" does not cover "role" (and names no column).
    expect(displayTextViolations([{ field: "role", cellRenderer: Chip }], ROWS, { skip: { rol: "x" } })).toEqual([
      'role: the filter reads "ea_lead" but the cell shows "Enterprise Architect"',
      "rol: skip names no column of this grid",
    ]);
    expect(displayTextViolations([{ cellRenderer: Chip }], ROWS)).toEqual([]);
  });

  it("leaves out a column with no filter and a column with no value", () => {
    const Buttons = () => <button>Delete</button>;
    const cols = [
      { colId: "actions", cellRenderer: Buttons },
      { field: "role", filter: false, cellRenderer: Chip },
    ];
    expect(displayTextViolations(cols, ROWS)).toEqual([]);
    // The same renderer-only label column WITH a filter is a violation.
    expect(displayTextViolations([{ field: "role", filter: true, cellRenderer: Chip }], ROWS)).toHaveLength(1);
    // A value from a getter alone, or a filter getter alone, is a value.
    expect(displayTextViolations([{ colId: "r", valueGetter: () => "ea_lead", cellRenderer: Chip }], ROWS)).toHaveLength(1);
    expect(displayTextViolations([{ colId: "r", filterValueGetter: () => "ea_lead", cellRenderer: Chip }], ROWS)).toHaveLength(1);
  });

  it("compares a cell drawn as separate lines with its filter text, line break and all", () => {
    const TwoLines = (p: { value?: unknown }) => {
      const [title, body] = String(p.value).split("\n");
      return (
        <div>
          <p>{title}</p>
          <p>{body}</p>
        </div>
      );
    };
    const cols = [{ field: "note", cellRenderer: TwoLines }];
    expect(displayTextViolations(cols, [{ note: "Vendor lock-in\nRunbook at the wiki" }])).toEqual([]);
    // A cell that drops the second line is still a mismatch.
    const FirstLine = (p: { value?: unknown }) => <p>{String(p.value).split("\n")[0]}</p>;
    expect(
      displayTextViolations(
        [{ field: "note", cellRenderer: FirstLine }],
        [{ note: "Vendor lock-in\nRunbook at the wiki" }],
      ),
    ).toEqual([
      'note: the filter reads "Vendor lock-in\nRunbook at the wiki" but the cell shows "Vendor lock-in"',
    ]);
  });

  it("uses a column's own filter value getter, and its formatter when it has no renderer", () => {
    const own = [
      { field: "role", filterValueGetter: () => "Enterprise Architect", cellRenderer: Chip },
      { field: "note", filterValueGetter: () => "World", valueFormatter: () => "Hello World" },
    ];
    expect(displayTextViolations(own, ROWS, { decorated: { note: "a greeting before the name" } })).toEqual([]);
    const wrong = [{ field: "note", filterValueGetter: () => "Other", valueFormatter: () => "Hello" }];
    expect(displayTextViolations(wrong, ROWS)).toEqual([
      'note: the filter reads "Other" but the cell shows "Hello"',
    ]);
  });

  it("hands a renderer the row, the value, the formatted value and the extra params", () => {
    const seen: Record<string, unknown>[] = [];
    const Spy = (p: Record<string, unknown>) => {
      seen.push(p);
      return <span>{String(p.valueFormatted)}</span>;
    };
    const cols = displayColumns([{ field: "role", valueFormatter: label, cellRenderer: Spy }]);
    expect(displayTextViolations(cols, ROWS, { rendererParams: { api: "the-api" } })).toEqual([]);
    expect(seen[0]).toMatchObject({
      value: "ea_lead",
      valueFormatted: "Enterprise Architect",
      data: ROWS[0],
      api: "the-api",
      rowIndex: 0,
    });
    expect((seen[0].column as { getColId: () => string }).getColId()).toBe("role");
  });

  it("reports one line per distinct violation", () => {
    const cols = displayColumns([{ field: "role", cellRenderer: Chip }]);
    expect(displayTextViolations(cols, [ROWS[0], ROWS[0]])).toHaveLength(1);
  });
});

describe("expectDisplayTextContract", () => {
  it("passes when the contract holds and throws, naming the column, when it does not", () => {
    const good = displayColumns([{ field: "role", valueFormatter: label, cellRenderer: Chip }]);
    expect(() => expectDisplayTextContract(good, ROWS)).not.toThrow();
    const bad = displayColumns([{ field: "role", cellRenderer: Chip }]);
    expect(() => expectDisplayTextContract(bad, ROWS)).toThrow(/role: the filter reads/);
  });
});
