declare module 'sql.js/dist/sql-wasm-inline.js' {
  import type initSqlJs from 'sql.js';
  const initInlineSqlJs: typeof initSqlJs;
  export default initInlineSqlJs;
}
