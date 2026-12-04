const { createClient } = require('@supabase/supabase-js');
const config = require('../config/env');

let clientInstance = null;
let adminInstance = null;

function isSupabaseConfigured() {
    return Boolean(config.supabase.url && (config.supabase.anonKey || config.supabase.serviceRoleKey));
}

function getSupabaseClient() {
    if (!isSupabaseConfigured()) return null;
    if (!clientInstance) {
        clientInstance = createClient(config.supabase.url, config.supabase.anonKey || config.supabase.serviceRoleKey, {
            auth: {
                persistSession: false,
                autoRefreshToken: false
            }
        });
    }
    return clientInstance;
}

function getSupabaseAdmin() {
    if (!isSupabaseConfigured()) return null;
    if (!adminInstance) {
        const key = config.supabase.serviceRoleKey || config.supabase.anonKey;
        adminInstance = createClient(config.supabase.url, key, {
            auth: {
                persistSession: false,
                autoRefreshToken: false
            }
        });
    }
    return adminInstance;
}

/**
 * Upload a document, video, or image to a Supabase Storage bucket
 */
async function uploadToSupabaseStorage(bucketName, filePath, buffer, contentType) {
    const admin = getSupabaseAdmin();
    if (!admin) {
        throw new Error('Supabase Storage is not configured. Falling back to local storage.');
    }

    // Ensure bucket exists
    try {
        await admin.storage.createBucket(bucketName, { public: true });
    } catch (_) {}

    const { data, error } = await admin.storage.from(bucketName).upload(filePath, buffer, {
        contentType,
        upsert: true
    });

    if (error) throw error;

    const { data: publicUrlData } = admin.storage.from(bucketName).getPublicUrl(filePath);
    return {
        path: data.path,
        publicUrl: publicUrlData.publicUrl
    };
}

module.exports = {
    isSupabaseConfigured,
    getSupabaseClient,
    getSupabaseAdmin,
    uploadToSupabaseStorage
};
