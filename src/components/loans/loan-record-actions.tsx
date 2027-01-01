"use client";

import {
  deleteLoanAction,
  deletePersonAction,
  updateLoanAction,
  updatePersonAction,
} from "@/actions/loans";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RecordActions } from "@/components/ui/record-actions";
import type { CurrencyCode } from "@/domain/format";
import { BN } from "@/i18n/bn";

export function PersonActions({
  person,
}: {
  person: { id: string; name: string; phone: string | null; note: string | null };
}) {
  return (
    <RecordActions
      label={person.name}
      onSave={updatePersonAction}
      onDelete={() => deletePersonAction(person.id)}
      confirmDelete={BN.loans.confirmDeletePerson}
    >
      <input type="hidden" name="personId" value={person.id} />
      <div className="space-y-1">
        <Label htmlFor="edit-person-name">{BN.loans.personNameLabel}</Label>
        <Input
          id="edit-person-name"
          name="name"
          defaultValue={person.name}
          required
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="edit-person-phone">{BN.loans.personPhoneLabel}</Label>
        <Input
          id="edit-person-phone"
          name="phone"
          type="tel"
          defaultValue={person.phone ?? ""}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="edit-person-note">{BN.loans.personNoteLabel}</Label>
        <Input
          id="edit-person-note"
          name="note"
          defaultValue={person.note ?? ""}
        />
      </div>
    </RecordActions>
  );
}

export function LoanActions({
  loan,
}: {
  loan: {
    id: string;
    principalMinor: number;
    currency: CurrencyCode;
    dueDate: string | null;
    note: string | null;
  };
}) {
  return (
    <RecordActions
      label={BN.loans.principalLabel}
      onSave={updateLoanAction}
      onDelete={() => deleteLoanAction(loan.id)}
      confirmDelete={BN.loans.confirmDeleteLoan}
    >
      <input type="hidden" name="loanId" value={loan.id} />
      <div className="space-y-1">
        <Label htmlFor={`edit-loan-amount-${loan.id}`}>
          {BN.loans.amountLabel} ({loan.currency})
        </Label>
        <Input
          id={`edit-loan-amount-${loan.id}`}
          name="amount"
          inputMode="decimal"
          defaultValue={(loan.principalMinor / 100).toFixed(2)}
          required
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`edit-loan-due-${loan.id}`}>
          {BN.loans.dueDateLabel}
        </Label>
        <Input
          id={`edit-loan-due-${loan.id}`}
          name="dueDate"
          type="date"
          defaultValue={loan.dueDate ?? ""}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`edit-loan-note-${loan.id}`}>
          {BN.loans.noteLabel}
        </Label>
        <Input
          id={`edit-loan-note-${loan.id}`}
          name="note"
          defaultValue={loan.note ?? ""}
        />
      </div>
    </RecordActions>
  );
}
