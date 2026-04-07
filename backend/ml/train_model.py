import os
import joblib
import numpy as np
import pandas as pd
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import StratifiedKFold, cross_validate
from sklearn.metrics import confusion_matrix, classification_report

# Paths (relative to backend/ml/)
BASE_DIR = os.path.dirname(__file__)
CSV_PATH = os.path.join(BASE_DIR, "..", "..", "data", "NSCLC-Radiomics-Lung1.clinical-version3-Oct-2019.csv")
FEATURES_DIR = os.path.join(BASE_DIR, "..", "..", "data", "features")
MODEL_DIR = os.path.join(BASE_DIR, "..", "..", "data", "models")
MODEL_PATH = os.path.join(MODEL_DIR, "risk_model.pkl")

def parse_stage(val):
    try:
        if pd.isna(val) or str(val) == 'NA':
            return 2
        digits = ''.join(filter(str.isdigit, str(val)))
        return int(digits[0]) if digits else 2
    except:
        return 2

def train():
    os.makedirs(MODEL_DIR, exist_ok=True)
    
    # Load CSV and filter first 60 rows
    print(f"Loading clinical data from {CSV_PATH}...")
    df = pd.read_csv(CSV_PATH).head(60)
    
    # Label derivation
    df['Survival.time'] = pd.to_numeric(df['Survival.time'], errors='coerce')
    df = df.dropna(subset=['Survival.time'])
    
    # qcut labels: [shortest survival -> highest risk]
    df['risk_label'] = pd.qcut(df['Survival.time'], q=3, labels=['High', 'Medium', 'Low'])
    
    # Feature Engineering
    X = []
    y = []
    
    hist_map = {'squamous': 0, 'adenocarcinoma': 1, 'large cell': 2, 'small cell': 3}
    
    print("Engineering features for 60 patients...")
    for _, row in df.iterrows():
        pid = row['PatientID']
        
        # 1. age
        age = float(row.get('age', 65.0)) if pd.notna(row.get('age')) else 65.0
        
        # 2. t_stage
        t = parse_stage(row.get('clinical.T.Stage'))
        
        # 3. n_stage
        n = parse_stage(row.get('Clinical.N.Stage'))
        
        # 4. m_stage
        m = parse_stage(row.get('Clinical.M.Stage'))
        
        # 5. histology_enc
        hist = str(row.get('histology', '')).lower()
        hist_enc = next((v for k, v in hist_map.items() if k in hist), 4)
        
        # 6. gender_enc
        gender = str(row.get('gender', '')).lower()
        gender_enc = 1 if 'male' in gender else 0
        
        # 7. volume_cm3
        vol = 50.0 # Default
        feat_path = os.path.join(FEATURES_DIR, f"{pid}_features.npy")
        if os.path.exists(feat_path):
            try:
                feats = np.load(feat_path, allow_pickle=True).item()
                vol = float(feats.get('volume_cm3', 50.0))
            except:
                pass
        else:
            # Estimate from t_stage
            estimates = {1: 15, 2: 45, 3: 90, 4: 160}
            vol = estimates.get(t, 50.0)
            
        X.append([age, t, n, m, hist_enc, gender_enc, vol])
        y.append(row['risk_label'])
        
    X = np.array(X)
    y = np.array(y)
    
    # Pipeline
    pipeline = Pipeline([
        ('scaler', StandardScaler()),
        ('clf', RandomForestClassifier(
            n_estimators=200,
            max_depth=4,
            min_samples_leaf=3,
            class_weight='balanced',
            random_state=42
        ))
    ])
    
    # Cross Validation
    print("\n=== CROSS-VALIDATION RESULTS ===")
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    scores = cross_validate(pipeline, X, y, cv=cv,
                            scoring=['accuracy', 'f1_weighted', 'precision_weighted', 'recall_weighted'],
                            return_train_score=True)
    
    print(f"Accuracy:  {scores['test_accuracy'].mean():.3f} (+/- {scores['test_accuracy'].std():.3f})")
    print(f"F1:        {scores['test_f1_weighted'].mean():.3f}")
    print(f"Precision: {scores['test_precision_weighted'].mean():.3f}")
    print(f"Recall:    {scores['test_recall_weighted'].mean():.3f}")
    
    # Final training
    pipeline.fit(X, y)
    
    # Classification Report
    y_pred = pipeline.predict(X)
    print("\n=== CLASSIFICATION REPORT (full data) ===")
    print(classification_report(y, y_pred, target_names=['High', 'Low', 'Medium']))
    
    print("\n=== CONFUSION MATRIX ===")
    print(confusion_matrix(y, y_pred, labels=['High', 'Medium', 'Low']))
    
    # Save model
    joblib.dump(pipeline, MODEL_PATH)
    print(f"\nModel saved to {MODEL_PATH}")
    
    label_counts = dict(pd.Series(y).value_counts())
    print(f"Label distribution: {label_counts}")

if __name__ == "__main__":
    train()
