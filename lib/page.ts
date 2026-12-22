import "server-only";
import { notFound } from "next/navigation";
import { ServiceError } from "./services/errors";

/** Loads a record for a page and shows the 404 page when it does not exist. */
export async function orNotFound<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    if (e instanceof ServiceError && e.code === "not_found") notFound();
    throw e;
  }
}
