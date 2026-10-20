"""Domain probes: realistic header sets for each business domain, and negatives that belong to none.

Written BEFORE the domain scoring was reworked, from how small-business exports are actually headed (Tally and Vyapar registers, POS bills,
OPD registers, payroll sheets, courier manifests, ad-campaign reports), so that the classifier is measured on something other than the
25 benchmark datasets. The author of the probes is also the author of the classifier's vocabulary, so treat the result as optimistic
until real files replace them.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

PROBES: list[tuple[str, str, list[str]]] = [
    # --- retail -------------------------------------------------------------------------------------------------------------
    ("tally_sales_register", "retail", ["Voucher No", "Date", "Party Name", "Item Name", "Qty", "Rate", "Amount", "GST", "Bill No"]),
    ("kirana_pos_bills", "retail", ["Bill No", "Item", "MRP", "Quantity", "Discount", "Total", "Cashier", "Outlet"]),
    ("vyapar_sale_items", "retail", ["Invoice Date", "Invoice No", "Customer", "Product", "HSN", "Qty", "Unit Price", "Tax", "Net Amount"]),
    ("ecommerce_orders", "retail", ["order_id", "order_date", "customer_id", "sku", "product_name", "category", "units", "selling_price", "revenue", "returned"]),
    ("store_daily_sales", "retail", ["Store", "City", "Date", "Category", "Units Sold", "Net Sales", "Footfall", "Basket Size"]),
    ("garment_shop_stock", "retail", ["Item Code", "Item Name", "Brand", "Size", "Stock Qty", "Purchase Rate", "Sale Rate", "Sales Amount"]),
    # --- finance ------------------------------------------------------------------------------------------------------------
    ("bank_statement", "finance", ["Txn Date", "Value Date", "Narration", "Cheque No", "Debit", "Credit", "Balance", "Branch"]),
    ("loan_book", "finance", ["Loan ID", "Borrower", "Sanction Date", "Principal", "Interest Rate", "Tenure", "EMI", "Outstanding", "Overdue Days"]),
    ("expense_ledger", "finance", ["Date", "Ledger", "Account Head", "Voucher Type", "Debit Amount", "Credit Amount", "Narration", "Cost Centre"]),
    ("budget_vs_actual", "finance", ["Department", "Month", "Budget", "Actual Spend", "Variance", "Revenue", "Expense", "Profit"]),
    ("credit_card_txns", "finance", ["transaction_id", "card_no", "merchant", "amount", "currency", "txn_date", "status", "limit", "payment_due"]),
    ("investment_portfolio", "finance", ["Folio No", "Scheme", "Units", "NAV", "Invested Amount", "Current Value", "Gain", "Purchase Date"]),
    # --- hr -----------------------------------------------------------------------------------------------------------------
    ("payroll_sheet", "hr", ["Emp Code", "Employee Name", "Department", "Designation", "Basic", "HRA", "PF", "ESI", "Net Salary", "Joining Date"]),
    ("attendance_register", "hr", ["Employee ID", "Name", "Date", "In Time", "Out Time", "Hours Worked", "Leave Type", "Shift"]),
    ("attrition_tracker", "hr", ["employee_id", "department", "manager", "tenure_years", "performance_rating", "last_promotion", "resigned", "exit_date"]),
    ("recruitment_pipeline", "hr", ["Candidate", "Position", "Source", "Applied Date", "Interview Round", "Offer Status", "Expected CTC", "Recruiter"]),
    ("leave_balance", "hr", ["EmpID", "Employee", "Casual Leave", "Sick Leave", "Earned Leave", "Leaves Taken", "Reporting Manager"]),
    ("training_records", "hr", ["Staff Id", "Staff Name", "Course", "Trainer", "Hours", "Completion Date", "Score", "Certification"]),
    # --- healthcare ---------------------------------------------------------------------------------------------------------
    ("opd_register", "healthcare", ["OPD No", "Patient Name", "Age", "Gender", "Doctor", "Diagnosis", "Visit Date", "Fee", "Follow Up"]),
    ("hospital_admissions", "healthcare", ["Admission ID", "Patient ID", "Ward", "Admit Date", "Discharge Date", "Length of Stay", "Diagnosis Code", "Total Bill", "Outcome"]),
    ("pharmacy_stock", "healthcare", ["Medicine", "Batch No", "Expiry Date", "Dosage", "Manufacturer", "Strips", "MRP", "Purchase Price", "Stock"]),
    ("lab_results", "healthcare", ["Sample ID", "Patient", "Test Name", "Result", "Unit", "Reference Range", "Collected On", "Technician", "Physician"]),
    ("clinic_appointments", "healthcare", ["appointment_id", "patient_id", "doctor_id", "specialty", "slot", "status", "consultation_fee", "referred_by"]),
    ("patient_vitals", "healthcare", ["Patient ID", "Date", "Blood Pressure", "Heart Rate", "Glucose", "Cholesterol", "BMI", "Medication", "Ward"]),
    # --- marketing ----------------------------------------------------------------------------------------------------------
    ("ad_campaign_report", "marketing", ["Campaign", "Ad Group", "Impressions", "Clicks", "CTR", "CPC", "Conversions", "Cost", "ROAS"]),
    ("email_campaigns", "marketing", ["campaign_name", "send_date", "recipients", "opens", "clicks", "unsubscribes", "bounce_rate", "conversions"]),
    ("lead_tracker", "marketing", ["Lead ID", "Lead Source", "Campaign", "Created On", "Stage", "Owner", "Deal Value", "Converted"]),
    ("social_media_stats", "marketing", ["Post Date", "Platform", "Post Type", "Reach", "Impressions", "Likes", "Shares", "Comments", "Link Clicks"]),
    ("website_traffic", "marketing", ["Date", "Channel", "Sessions", "Users", "Bounce Rate", "Pages per Session", "Goal Completions", "Source Medium"]),
    ("customer_acquisition", "marketing", ["Month", "Channel", "Spend", "New Customers", "CAC", "Leads", "Conversion Rate", "Campaign"]),
    # --- logistics ----------------------------------------------------------------------------------------------------------
    ("courier_manifest", "logistics", ["AWB No", "Booking Date", "Origin", "Destination", "Weight", "Carrier", "Delivery Status", "Delivered On", "Freight"]),
    ("fleet_log", "logistics", ["Vehicle No", "Driver", "Trip Date", "Route", "Distance", "Fuel Litres", "Toll", "Load", "Delay Hours"]),
    ("warehouse_inventory", "logistics", ["SKU", "Warehouse", "Bin", "Inbound Date", "Outbound Date", "Quantity", "Pallets", "Supplier", "Dispatch Status"]),
    ("shipment_tracking", "logistics", ["shipment_id", "tracking_number", "carrier", "origin_city", "destination_city", "dispatch_date", "eta", "delivered", "transit_days"]),
    ("delivery_runs", "logistics", ["Run ID", "Rider", "Hub", "Orders Delivered", "Failed Attempts", "Distance Km", "Delivery Time", "Pincode"]),
    ("procurement_log", "logistics", ["PO No", "Supplier", "Item", "Ordered Qty", "Received Qty", "Lead Time Days", "Freight Cost", "Warehouse", "Shipment Date"]),
]

# Belong to none of the six: a sensible classifier says unknown.
NEGATIVES: list[tuple[str, str, list[str]]] = [
    ("weather_station", "unknown", ["timestamp", "temperature_c", "humidity", "pressure", "wind_speed", "rainfall", "battery_voltage"]),
    ("student_marks", "unknown", ["Roll No", "Student", "Class", "Maths", "Science", "English", "Total Marks", "Grade", "Attendance"]),
    ("cricket_scores", "unknown", ["Match", "Team", "Opponent", "Runs", "Wickets", "Overs", "Venue", "Result"]),
    ("sensor_readings", "unknown", ["device", "ts", "voltage", "current", "vibration", "temperature", "state"]),
    ("survey_responses", "unknown", ["Respondent", "Age Group", "Q1", "Q2", "Q3", "Q4", "Q5", "Comments"]),
    ("library_books", "unknown", ["Accession No", "Title", "Author", "Publisher", "Year", "Shelf", "Issued To", "Due Date"]),
    ("sports_league", "unknown", ["Player", "Club", "Goals", "Assists", "Minutes", "Yellow Cards", "Position", "Season"]),
    ("energy_meter", "unknown", ["meter_id", "reading_date", "kwh", "peak_demand", "voltage", "power_factor", "tariff_slab"]),
]

_NUMERIC = ("qty", "quantity", "units", "amount", "rate", "price", "mrp", "total", "salary", "basic", "hra", "pf", "esi", "fee", "cost", "spend", "budget",
            "actual", "variance", "revenue", "expense", "profit", "debit", "credit", "balance", "principal", "interest", "tenure", "emi", "outstanding", "overdue",
            "age", "hours", "score", "weight", "distance", "freight", "toll", "delay", "impressions", "clicks", "ctr", "cpc", "conversions", "roas", "reach",
            "likes", "shares", "comments", "sessions", "users", "bounce", "leads", "cac", "nav", "gain", "value", "stock", "strips", "pallets", "days", "litres",
            "goals", "runs", "wickets", "marks", "maths", "science", "english", "temperature", "humidity", "pressure", "wind", "rain", "voltage", "current",
            "kwh", "demand", "vibration", "heart", "glucose", "cholesterol", "bmi", "recipients", "opens", "unsubscribes", "gst", "tax", "discount", "footfall",
            "basket", "gst", "limit", "assists", "minutes", "cards", "q1", "q2", "q3", "q4", "q5", "overs", "year", "run", "orders", "attempts", "received", "ordered", "lead")


def _kind(name: str) -> str:
    n = name.lower().replace("_", " ")
    if any(w in n.split() or w in n for w in ("date", "on", "time", "ts", "eta", "timestamp")) and "round" not in n and "ctc" not in n:
        if any(w in n for w in ("date", "timestamp", " on", "eta")) or n in ("ts", "in time", "out time", "delivery time"):
            return "date"
    if any(w in n.split() for w in ("id", "no", "code", "awb", "sku", "folio", "voucher", "number")) or n.endswith((" id", " no")) or n in ("empid", "emp code", "awb no"):
        return "id"
    if any(w in n for w in _NUMERIC):
        return "number"
    return "text"


def frame_for(columns: list[str], rows: int = 80, seed: int = 11) -> pd.DataFrame:
    """A frame with these headers and plausible values (dates, unique ids, positive numbers, a few categories per text column)."""
    rng = np.random.default_rng(seed)
    data: dict[str, object] = {}
    for column in columns:
        kind = _kind(column)
        if kind == "date":
            data[column] = pd.date_range("2024-01-01", periods=rows, freq="D").strftime("%Y-%m-%d")
        elif kind == "id":
            data[column] = [f"{column[:3].upper()}-{i:05d}" for i in range(rows)]
        elif kind == "number":
            data[column] = np.round(rng.uniform(5, 5000, rows), 2)
        else:
            data[column] = [f"{column[:4]}{i % 5}" for i in range(rows)]
    return pd.DataFrame(data)
