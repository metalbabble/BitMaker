const SIZE = 32;
const BEVEL = 4;

/** How many blocks stick out from the window's edge in each row, from the top down. */
const TOP = [7, 5, 5, 3, 4, 2, 2, 1, 1, 2, 1, 0, 1, 1];
const BOTTOM = [0, 0, 1, 0, 1, 1, 2, 1, 3, 2, 3, 4, 6, 7];

function Block({ column, row, kind = '' }: { column: number; row: number; kind?: 'gold' | 'red' | '' }) {
  return (
    <g className={`block ${kind}`} transform={`translate(${column * SIZE} ${row * SIZE})`}>
      <rect className="shade" width={SIZE} height={SIZE} />
      <rect className="shine" width={SIZE - BEVEL} height={SIZE - BEVEL} />
      <rect className="face" x={BEVEL} y={BEVEL} width={SIZE - 2 * BEVEL} height={SIZE - 2 * BEVEL} />
    </g>
  );
}

function Wall({ rows, loose, className }: { rows: number[]; loose: { column: number; row: number; kind: 'gold' | 'red' }; className: string }) {
  return (
    <div className={`block-wall ${className}`} aria-hidden="true">
      <svg width={Math.max(...rows) * SIZE} height={rows.length * SIZE} shapeRendering="crispEdges">
        {rows.flatMap((count, row) => Array.from({ length: count }, (_, column) => <Block key={`${column},${row}`} column={column} row={row} />))}
        <Block {...loose} />
      </svg>
    </div>
  );
}

/** The crumbling blocks of the app icon, down the left edge of the start screen. Each half keeps to its own corner. */
export function BlockWall() {
  return (
    <>
      <Wall className="top" rows={TOP} loose={{ column: 4, row: 7, kind: 'gold' }} />
      <Wall className="bottom" rows={BOTTOM} loose={{ column: 2, row: 5, kind: 'red' }} />
    </>
  );
}
