// Shared by the application and the private offline maintenance utilities.
// No user-supplied filename or other free text may be used as a path component.
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function evidenceKey({ tenant, ref, id, mime, storage }) {
  if (!uuid.test(id)) throw Error("Invalid evidence ID");
  if (storage === "local" || storage === "s3") return id;
  if (
    !["local-v2", "s3-v2"].includes(storage) ||
    !uuid.test(tenant) ||
    !/^SU-[0-9A-F]{12}$/.test(ref)
  )
    throw Error("Invalid evidence location");
  const folder = new Map([
    ["application/pdf", "documents"],
    ["image", "images"],
    ["video", "videos"],
    ["audio", "audio"],
  ]).get(mime === "application/pdf" ? mime : mime.split("/")[0]);
  if (!folder) throw Error("Unknown evidence type");
  return ["v2", tenant, ref, folder, id].join("/");
}
