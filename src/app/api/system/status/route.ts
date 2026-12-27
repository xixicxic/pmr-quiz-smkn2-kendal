import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const supabase = createAdminClient();

    const { data: settings, error: settingsError } = await supabase
      .from("system_settings")
      .select("identity_mode, exam_status")
      .eq("id", 1)
      .single();

    if (settingsError) {
      return NextResponse.json(
        {
          connected: false,
          error: settingsError.message,
        },
        { status: 500 }
      );
    }

    const { count: adminCount, error: adminError } = await supabase
      .from("admin_profiles")
      .select("*", { count: "exact", head: true });

    if (adminError) {
      return NextResponse.json(
        {
          connected: false,
          error: adminError.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      connected: true,
      database: "Supabase PostgreSQL",
      systemSettings: settings,
      adminCount: adminCount ?? 0,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        connected: false,
        error: err instanceof Error ? err.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}