export type NewPatientInput = {
  registration_number: string;
  date_of_birth: string;
  /** 비우면 성별 없이 등록(안축장 자동 입력에서 성별을 못 읽었을 때). */
  sex?: "male" | "female";
  ethnicity_id: string;
  email?: string;
};

export type UpdatePatientInput = {
  id: string;
  date_of_birth?: string;
  sex?: "male" | "female";
  memo?: string;
};

export type MyopiaStatus =
  | "myopia"
  | "high_myopia"
  | "emmetropia"
  | "hyperopia";

export type PatientData = {
  nearwork_activity: {
    hours: number;
  };
  outdoor_activity: {
    hours: number;
  };
  mother_myopia_status: {
    status: MyopiaStatus;
    /** 도수(구면, D). 보호자가 앱에서 적는다. 모르면 비어 있다. */
    sph_od?: number | null;
    sph_os?: number | null;
  };
  father_myopia_status: {
    status: MyopiaStatus;
    sph_od?: number | null;
    sph_os?: number | null;
  };
};
