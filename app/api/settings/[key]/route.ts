import {
  getFeatureSetting,
  ownsConnection,
  setFeatureSetting,
} from "@/lib/server/feature-settings";
import { getRequestUser, hasSameOrigin } from "@/lib/server/session";
import { readSalaryPlan, SALARY_PLAN_KEY } from "@/lib/budget";

type RouteContext = { params: Promise<{ key: string }> };

function connectionId(request: Request) {
  return new URL(request.url).searchParams.get("connectionId");
}

function validKey(key: string) {
  return /^[a-z0-9_]{1,64}$/.test(key);
}

export async function GET(request: Request, { params }: RouteContext) {
  const user = await getRequestUser(request);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const id = connectionId(request);
  if (!id)
    return Response.json({ error: "Missing connection" }, { status: 400 });
  const { key } = await params;
  if (!validKey(key)) {
    return Response.json({ error: "Invalid setting key" }, { status: 400 });
  }
  if (!(await ownsConnection(user.id, id))) {
    return Response.json({ error: "Connection not found" }, { status: 404 });
  }
  return Response.json(
    { value: await getFeatureSetting(user.id, id, key) },
    { headers: { "cache-control": "private, no-store" } }
  );
}

export async function PUT(request: Request, { params }: RouteContext) {
  if (!hasSameOrigin(request)) {
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  }
  const user = await getRequestUser(request);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const id = connectionId(request);
  const body = (await request.json().catch(() => null)) as {
    value?: unknown;
  } | null;
  const { key } = await params;
  const maxLength = key === SALARY_PLAN_KEY ? 32768 : 4096;
  if (!id || typeof body?.value !== "string" || body.value.length > maxLength) {
    return Response.json({ error: "Invalid setting" }, { status: 400 });
  }
  if (!validKey(key)) {
    return Response.json({ error: "Invalid setting key" }, { status: 400 });
  }
  if (
    key === "transfer_category" &&
    body.value !== "auto" &&
    (!/^[1-9]\d*$/.test(body.value) ||
      !Number.isSafeInteger(Number(body.value)))
  ) {
    return Response.json(
      { error: "Invalid transfer category" },
      { status: 400 }
    );
  }
  if (key === SALARY_PLAN_KEY && !readSalaryPlan(body.value)) {
    return Response.json({ error: "Invalid salary plan" }, { status: 400 });
  }
  if (!(await setFeatureSetting(user.id, id, key, body.value))) {
    return Response.json({ error: "Connection not found" }, { status: 404 });
  }
  return Response.json({ ok: true });
}
