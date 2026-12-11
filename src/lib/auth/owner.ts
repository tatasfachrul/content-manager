import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getAllowedUserEmail } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export class OwnerAuthError extends Error {
  readonly status: 401 | 403;

  constructor(status: 401 | 403, message: string) {
    super(message);
    this.name = "OwnerAuthError";
    this.status = status;
  }
}

export function isAllowedOwnerEmail(email: string | null | undefined): boolean {
  if (!email) {
    return false;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) {
    return false;
  }

  return normalizedEmail === getAllowedUserEmail().trim().toLowerCase();
}

export async function getOwnerUser(): Promise<User | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    return null;
  }

  if (!isAllowedOwnerEmail(data.user.email)) {
    return null;
  }

  return data.user;
}

export async function requireOwner(): Promise<User> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    throw new OwnerAuthError(401, "Authentication required.");
  }

  if (!isAllowedOwnerEmail(data.user.email)) {
    throw new OwnerAuthError(
      403,
      "This account is not authorized to access this workspace."
    );
  }

  return data.user;
}

export async function requireOwnerOrResponse(): Promise<
  { user: User; response?: never } | { user?: never; response: NextResponse }
> {
  try {
    const user = await requireOwner();
    return { user };
  } catch (error) {
    if (error instanceof OwnerAuthError) {
      return {
        response: NextResponse.json(
          { error: error.message },
          { status: error.status }
        ),
      };
    }

    throw error;
  }
}
