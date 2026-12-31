
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = "https://jxmvgfscbspsbunozjek.supabase.co";

const SUPABASE_KEY = "sb_publishable_eWsidmHDimyshyy_50HkDA_9PydPwyV";

export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);
void import('./navigation.js').catch(() => {});
