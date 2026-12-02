import pool from './config/db.js';

async function testConnection() {
    try {
        const connection = await pool.query('SELECT NOW() AS connected_at');
        console.log('Supabase connection successful');
        console.log('Connected at:', connection.rows[0].connected_at);

        const result = await pool.query('SELECT COUNT(*) AS total FROM public.users');
        console.log('Total users:', result.rows[0].total);
    } catch (err) {
        console.error('Supabase query failed:', err.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
}

testConnection();