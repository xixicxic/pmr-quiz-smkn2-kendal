import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const admin = createAdminClient();
    const { count, error } = await admin
      .from("admin_profiles")
      .select("*", { count: "exact", head: true });

    if (error) {
      return NextResponse.json(
        { needsSetup: false, adminCount: 0, error: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      needsSetup: (count ?? 0) === 0,
      adminCount: count ?? 0,
    });
  } catch (err) {
    return NextResponse.json(
      {
        needsSetup: false,
        adminCount: 0,
        error: err instanceof Error ? err.message : "Kesalahan tidak diketahui",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const admin = createAdminClient();

    const { count, error: countError } = await admin
      .from("admin_profiles")
      .select("*", { count: "exact", head: true });

    if (countError) {
      return NextResponse.json(
        { ok: false, error: `Gagal membaca admin_profiles: ${countError.message}` },
        { status: 500 }
      );
    }

    if ((count ?? 0) > 0) {
      return NextResponse.json(
        { ok: false, error: "Super Admin pertama sudah dibuat. Silakan login di /admin/login." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const fullName = String(body.fullName || "").trim();

    if (!email || !password || !fullName) {
      return NextResponse.json(
        { ok: false, error: "Nama lengkap, email, dan password wajib diisi." },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { ok: false, error: "Password minimal 6 karakter." },
        { status: 400 }
      );
    }

    let userId: string | null = null;

    // Coba buat user baru di Supabase Auth
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

    if (!createError && created.user) {
      userId = created.user.id;
    } else {
      // Jika gagal karena email sudah terdaftar, cari user yang sudah ada
      const pesanError = (createError?.message || "").toLowerCase();
      const sudahAda =
        pesanError.includes("already") ||
        pesanError.includes("registered") ||
        pesanError.includes("exists");

      if (!sudahAda) {
        return NextResponse.json(
          { ok: false, error: createError?.message || "Gagal membuat akun auth." },
          { status: 400 }
        );
      }

      const { data: listData, error: listError } = await admin.auth.admin.listUsers();
      if (listError) {
        return NextResponse.json(
          { ok: false, error: `Gagal memeriksa daftar user auth: ${listError.message}` },
          { status: 500 }
        );
      }

      const existingUser = listData.users.find(
        (u) => (u.email || "").toLowerCase() === email
      );

      if (!existingUser) {
        return NextResponse.json(
          { ok: false, error: "Email terdeteksi sudah terdaftar tetapi tidak ditemukan di daftar user." },
          { status: 400 }
        );
      }

      // Perbarui password agar sesuai dengan yang baru diisi di form setup
      const { error: updateError } = await admin.auth.admin.updateUserById(
        existingUser.id,
        {
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName },
        }
      );

      if (updateError) {
        return NextResponse.json(
          { ok: false, error: `Gagal memperbarui user lama: ${updateError.message}` },
          { status: 500 }
        );
      }

      userId = existingUser.id;
    }

    if (!userId) {
      return NextResponse.json(
        { ok: false, error: "ID pengguna tidak ditemukan setelah proses auth." },
        { status: 500 }
      );
    }

    const { error: profileError } = await admin.from("admin_profiles").insert({
      id: userId,
      email,
      full_name: fullName,
      role: "super_admin",
      is_active: true,
    });

    if (profileError) {
      return NextResponse.json(
        { ok: false, error: `Gagal menyimpan profil admin: ${profileError.message}` },
        { status: 500 }
      );
    }

    await admin.from("audit_logs").insert({
      actor_type: "admin",
      actor_id: userId,
      action: "BOOTSTRAP_SUPER_ADMIN",
      details: { email, full_name: fullName },
    });

    return NextResponse.json({
      ok: true,
      message: "Super Admin berhasil dibuat. Silakan login.",
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Kesalahan tidak diketahui" },
      { status: 500 }
    );
  }
}