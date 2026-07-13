"use client";

// P2-CORE-3A B3 — the ONLY binding point between the supplier-assignment panel and the real B2
// server actions (assignmentActions.ts). It binds the nine approved actions into the panel's
// injected-actions prop and refreshes server truth after a successful mutation. The pure view holds
// zero action/Supabase imports; all writes go through the B2 RPC-backed actions (never the client).
import { useRouter } from "next/navigation";
import {
  assignReservationSupplier,
  updateReservationSupplierAssignment,
  confirmReservationSupplierAssignment,
  unconfirmReservationSupplierAssignment,
  cancelReservationSupplierAssignment,
  markReservationSupplierCategoryComplete,
  markReservationSupplierCategoryNA,
  reopenReservationSupplierCategory,
  updateReservationSupplierCategoryNote,
} from "../assignmentActions";
import { SupplierAssignmentPanel, type SupplierAssignmentPanelProps } from "./SupplierAssignmentPanel";
import type { SupplierPanelActions } from "./supplierAssignmentPanelModel";

const boundActions: SupplierPanelActions = {
  assignReservationSupplier,
  updateReservationSupplierAssignment,
  confirmReservationSupplierAssignment,
  unconfirmReservationSupplierAssignment,
  cancelReservationSupplierAssignment,
  markReservationSupplierCategoryComplete,
  markReservationSupplierCategoryNA,
  reopenReservationSupplierCategory,
  updateReservationSupplierCategoryNote,
};

type ConnectedProps = Omit<SupplierAssignmentPanelProps, "actions" | "onChanged">;

export default function SupplierAssignmentPanelConnected(props: ConnectedProps) {
  const router = useRouter();
  return <SupplierAssignmentPanel {...props} actions={boundActions} onChanged={() => router.refresh()} />;
}
