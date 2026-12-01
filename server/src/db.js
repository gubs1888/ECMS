const { AsyncLocalStorage } = require('node:async_hooks');
const { Pool, types } = require('pg');

const transactions = new AsyncLocalStorage();
let pool;

// PostgreSQL returns bigint aggregates as strings. ECMS counters use safe JS integers.
types.setTypeParser(types.builtins.INT8, (value) => {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new RangeError('Database integer is out of range');
  return number;
});

function connectionPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!connectionString) throw new Error('Set DATABASE_URL to a PostgreSQL connection string.');
    pool = new Pool({ connectionString, max: 4, connectionTimeoutMillis: 10000, allowExitOnIdle: true });
    pool.on('error', (err) => console.error('Idle PostgreSQL connection failed:', err.code));
  }
  return pool;
}

function query(sql, params) {
  return (transactions.getStore() || connectionPool()).query(sql, params);
}

function prepare(sql) {
  let parameter = 0;
  const statement = sql.replace(/'(?:''|[^'])*'|\?/g, (token) =>
    token === '?' ? '$' + ++parameter : token
  );
  return {
    async get(...params) {
      return (await query(statement, params)).rows[0];
    },
    async all(...params) {
      return (await query(statement, params)).rows;
    },
    async run(...params) {
      const result = await query(statement, params);
      return { changes: result.rowCount, insertedId: result.rows[0]?.id };
    },
  };
}

function transaction(work) {
  return async (...args) => {
    const client = await connectionPool().connect();
    let connectionError;
    try {
      await client.query('BEGIN');
      const result = await transactions.run(client, () => work(...args));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        connectionError = rollbackError;
      }
      throw err;
    } finally {
      client.release(connectionError);
    }
  };
}

async function close() {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}

module.exports = { prepare, exec: query, transaction, close };
