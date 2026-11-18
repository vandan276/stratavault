import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function truncateMiddle(value: string, head = 8, tail = 6): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

export function formatUtcDate(input: string | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  return date.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}
