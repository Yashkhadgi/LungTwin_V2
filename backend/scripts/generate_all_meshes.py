import sys, os, time, traceback

# Add backend to path so we can import modules
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from pipeline.mesh_generator import generate_meshes

PATIENTS = [f"LUNG1-{str(i).zfill(3)}" for i in range(1, 61)]

def main():
    results = {'success': [], 'skipped': [], 'failed': []}
    total = len(PATIENTS)

    print(f"Starting mesh generation for {total} patients...")
    print("=" * 60)

    for i, pid in enumerate(PATIENTS, 1):
        print(f"[{i:02d}/{total}] {pid} ... ", end='', flush=True)
        t0 = time.time()
        try:
            # force=False ensures we don't re-generate if files exist
            paths = generate_meshes(pid, force=False)
            elapsed = time.time() - t0

            # Check if files actually exist and have size > 0
            lung_ok  = os.path.exists(paths['lung_path'])  and os.path.getsize(paths['lung_path'])  > 1000
            tumor_ok = os.path.exists(paths['tumor_path']) and os.path.getsize(paths['tumor_path']) > 500

            if lung_ok and tumor_ok:
                lung_kb  = os.path.getsize(paths['lung_path'])  // 1024
                tumor_kb = os.path.getsize(paths['tumor_path']) // 1024
                print(f"OK ({elapsed:.1f}s) lung={lung_kb}KB tumor={tumor_kb}KB")
                results['success'].append(pid)
            else:
                print(f"INCOMPLETE — lung_ok={lung_ok} tumor_ok={tumor_ok}")
                results['failed'].append((pid, 'incomplete files'))

        except FileNotFoundError as e:
            print(f"SKIP — DICOM not found")
            results['skipped'].append((pid, str(e)[:80]))

        except Exception as e:
            elapsed = time.time() - t0
            print(f"FAILED ({elapsed:.1f}s) — {str(e)[:100]}")
            results['failed'].append((pid, str(e)[:100]))
            traceback.print_exc()

    print("\n" + "=" * 60)
    print(f"DONE — Success: {len(results['success'])} | "
          f"Skipped: {len(results['skipped'])} | "
          f"Failed: {len(results['failed'])}")

    if results['failed']:
        print("\nFailed patients:")
        for pid, err in results['failed']:
            print(f"  {pid}: {err}")

    if results['skipped']:
        print(f"\nSkipped (no DICOM): {len(results['skipped'])} patients")

if __name__ == "__main__":
    main()
