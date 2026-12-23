import { useContext, useEffect, useRef, useState } from "react";
import { UserContext } from "../../App";
import { PrimaryButton, PrimaryNagativeButton, BlackButton, DangerButton } from "../../components/button";
import { CenteredDiv } from "../../components/div";
import { SearchInput, TextInput } from "../../components/input";
import Search from "@mui/icons-material/Search";
import Add from "@mui/icons-material/Add";
import styled from "styled-components";
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getCountryList,
  getEthnicityList,
  getInstrumentList,
} from "../../api/static";
import { getHospitalList } from "../../api/hospital";
import { registerProfessional } from "../../api/healthcare_professional";
import {
  createPatientDeletionRequest,
  deletePatient,
  getPatients,
  registerPatient,
  updatePatient,
} from "../../api/patient";
import type { UpdatePatientInput } from "../../types/patient";
import { useNavigate, useLocation } from "react-router";
import { HttpError } from "../../lib/fetch";
import ConfirmDialog from "../../components/dialog";
import { PatientCard } from "../../components/patient_card";
import { LinkInviteDialog } from "../../components/link_invite_dialog";
import { MemoDialog } from "../../components/memo_dialog";
import NotLoggedIn from "../../components/not_logged_in";
import { professionalRoleList, MOBILE_MEDIA } from "../../lib/constants";
import HospitalSelector from "../../components/hospital_selector";
import { hospitalDisplayName } from "../../lib/hospitalName";
import { useLanguage } from "../../lib/language_context";
import AutoImportPanel from "./auto_import";
import { normalizeRegNo } from "../../lib/axial_import/parse";

const CenteredDivWithGap = styled(CenteredDiv)`
  gap: 32px;
  padding: 16px;
`;

export default function ProfessionalProfile() {
  const { user } = useContext(UserContext);
  // 처방전 화면의 [의료인 등록하기] 로 오면 등록 창을 바로 연다.
  const location = useLocation();
  const [registerDialogOpen, setRegisterDialogOpen] = useState(() => !!(location.state as { register?: boolean } | null)?.register);
  if (user == null) return <NotLoggedIn />;
  else if (user.healthcare_professional == null) {
    return (
      <>
        <CenteredDivWithGap>
          You are not registered as a healthcare professional.
          <PrimaryButton onClick={() => setRegisterDialogOpen(true)}>
            Register
          </PrimaryButton>
        </CenteredDivWithGap>
        <ProfessionalRegisterDialog
          open={registerDialogOpen}
          onClose={() => setRegisterDialogOpen(false)}
        />
      </>
    );
  } else if (!user.healthcare_professional.approved) {
    return (
      <CenteredDivWithGap>
        <p style={{ textAlign: "center" }}>
          Your healthcare professional registration is pending. Please wait
          until it is approved.
          <br />
          Your user id is
        </p>
        <strong>{user.id}</strong>
      </CenteredDivWithGap>
    );
  } else {
    //approved healthcare professional
    return <PatientManage />;
  }
}

const SearchWrapper = styled.div`
  position: relative;
  display: flex;
  align-items: center;
`;

const SearchIcon = styled.div`
  position: absolute;
  right: 14px;
  color: #86868b;
  display: flex;
  align-items: center;
  pointer-events: none;
`;

function PatientSearch({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <SearchWrapper>
      <SearchInput
        placeholder="Search by registration # or memo"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ paddingRight: "40px" }}
      />
      <SearchIcon>
        <Search style={{ fontSize: "20px" }} />
      </SearchIcon>
    </SearchWrapper>
  );
}

const PatientOrderBySelect = styled.select`
  padding: 10px 16px;
  border-radius: 24px;
  border: 1px solid #e0e0e0;
  background-color: white;
  font-size: 14px;
  color: #1d1d1f;
  cursor: pointer;
  transition: border-color 0.2s;

  &:focus {
    outline: none;
    border-color: #00B167;
  }
`;

function PatientOrderBy({
  onSelect,
}: {
  onSelect: (
    orderBy: "created_at" | "registration_number" | "date_of_birth" | "sex",
    orderByDirection: "asc" | "desc",
  ) => void;
}) {
  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const [orderBy, orderByDirection] = e.target.value.split("-") as [
      "created_at" | "registration_number" | "date_of_birth" | "sex",
      "asc" | "desc",
    ];
    onSelect(orderBy, orderByDirection);
  };

  return (
    <PatientOrderBySelect onChange={handleChange}>
      <option value="created_at-desc">Created (Desc)</option>
      <option value="created_at-asc">Created (Asc)</option>
      <option value="registration_number-desc">Registration # (Desc)</option>
      <option value="registration_number-asc">Registration # (Asc)</option>
      <option value="date_of_birth-desc">Date of Birth (Desc)</option>
      <option value="date_of_birth-asc">Date of Birth (Asc)</option>
      <option value="sex-desc">Sex (Desc)</option>
      <option value="sex-asc">Sex (Asc)</option>
    </PatientOrderBySelect>
  );
}

const ContainerDiv = styled.div`
  max-width: 1100px;
  margin: 0 auto;
  padding: 0 24px;

  @media ${MOBILE_MEDIA} {
    padding: 0 16px;
  }
`;

const PatientManageHeaderDiv = styled.div`
  width: 100%;
  margin-top: 48px;
  margin-bottom: 24px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;

  @media ${MOBILE_MEDIA} {
    margin-top: 24px;
    flex-direction: column;
    align-items: stretch;
  }
`;

const PatientSearchDiv = styled.div`
  display: flex;
  gap: 16px;

  @media ${MOBILE_MEDIA} {
    flex-direction: column;
    gap: 8px;
  }
`;

function PatientManage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const { user } = useContext(UserContext);

  const [orderBy, setOrderBy] = useState<
    "created_at" | "registration_number" | "date_of_birth" | "sex"
  >("created_at");
  const [orderByDirection, setOrderByDirection] = useState<"asc" | "desc">(
    "desc",
  );

  const hospital = user.healthcare_professional.hospital;
  const { language } = useLanguage();
  return (
    <>
      <ContainerDiv>
        <h1 style={{
          fontSize: "2.5rem",
          fontWeight: 700,
          color: "#1d1d1f",
          marginTop: "48px",
        }}>
          {hospitalDisplayName(hospital, language)}<span style={{
            display: "inline-block",
            width: "10px",
            height: "10px",
            backgroundColor: "#00B167",
            borderRadius: "50%",
            marginLeft: "4px",
            verticalAlign: "super",
            fontSize: "0.5em",
          }} />
        </h1>
        <PatientManageHeaderDiv>
          <PatientSearchDiv>
            <PatientSearch value={search} onChange={setSearch} />
            <PatientOrderBy
              onSelect={(orderBy, orderByDirection) => {
                setOrderBy(orderBy);
                setOrderByDirection(orderByDirection);
              }}
            />
          </PatientSearchDiv>
          <div style={{ display: "flex", gap: "12px" }}>
            {user.healthcare_professional?.is_admin && (
              <DangerButton
                onClick={() => navigate("/patient_delete_request")}
              >
                Pending deletion requests
              </DangerButton>
            )}
            {user.rx_pilot && (
              <PrimaryButton onClick={() => navigate("/prescription")}>
                안경처방전 발행
              </PrimaryButton>
            )}
            <BlackButton onClick={() => setOpen(true)}>
              <Add style={{ fontSize: "18px" }} /> New patient
            </BlackButton>
          </div>
        </PatientManageHeaderDiv>
        {/* 공개 범위는 백엔드 AXIAL_IMPORT_EMAILS("*" 면 전체). 로컬 개발 서버에선 늘 보인다. */}
        {(user.axial_import || import.meta.env.DEV) && <AutoImportPanel />}
        <PatientList
          search={search}
          orderBy={orderBy}
          orderByDirection={orderByDirection}
        />
      </ContainerDiv>
      <PatientRegisterDialog open={open} setOpen={setOpen} />
    </>
  );
}

function ProfessionalRegisterDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const countryQuery = useQuery({
    queryKey: ["country"],
    queryFn: getCountryList,
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const hospitalQuery = useQuery({
    queryKey: ["hospital"],
    queryFn: getHospitalList,
  });

  const ethnicityQuery = useQuery({
    queryKey: ["ethnicity"],
    queryFn: getEthnicityList,
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const instrumentQuery = useQuery({
    queryKey: ["instrument"],
    queryFn: getInstrumentList,
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: registerProfessional,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["currentUser"] });
      onClose();
      if (createNewHospital)
        alert(
          "You are now admin of the hospital.\nYou can visit 'My profile' to approve others to join",
        );
      else alert("Please wait for approval by hospital admin to join");
    },
    onError: () => alert("An error occured"),
  });

  const name = useRef("");
  const [countryId, setCountryId] = useState("");

  const [hospitalCode, setHospitalCode] = useState("");
  const hospitalName = useRef("");
  const hospitalNameKo = useRef("");
  const [hospitalCountryId, setHospitalCountryId] = useState("");

  const defaultEthnicityId = useRef("");
  const defaultInstrumentId = useRef("");

  const [role, setRole] = useState<string>(professionalRoleList[0]);

  useEffect(() => {
    if (countryQuery.isSuccess) {
      // 기본은 대한민국. 목록 맨 앞(가나다·ABC 순이 아님)이 그대로 잡혀 엉뚱한 나라로 가입되곤 했다.
      const list = countryQuery.data ?? [];
      const first = list.find((c: any) => c.code === "KR") ?? list[0];
      setCountryId(first?.id);
      setHospitalCountryId(first?.id);
    }
  }, [countryQuery.isSuccess]);

  const [createNewHospital, setCreateNewHospital] = useState(false);

  const hospitalId = hospitalQuery.data?.find(
    (e: any) => e.code === hospitalCode,
  )?.id;

  const handleSubmit = () => {
    if (!name.current) {
      alert("Missing field: name");
      return;
    }

    if (createNewHospital) {
      if (!/^[a-zA-Z0-9]{1,10}$/.test(hospitalCode)) {
        alert("Invalid hospital code");
        return;
      }
      if (!hospitalName.current) {
        alert("Missing field: hospital name");
        return;
      }
      if (hospitalId != null) {
        alert("Hospital code already exists");
        return;
      }
    }

    if (!createNewHospital) {
      if (hospitalId == null) {
        alert("Hospital not found");
        return;
      }
    }
    const hospitalData = createNewHospital
      ? {
          name: hospitalName.current,
          name_ko: hospitalNameKo.current.trim() || null,
          country_id: hospitalCountryId,
          code: hospitalCode,
        }
      : {
          id: hospitalQuery.data.find((e: any) => e.code === hospitalCode)?.id,
        };
    const data = {
      name: name.current,
      country_id: countryId,
      hospital: hospitalData,
      role,
      default_ethnicity_id: defaultEthnicityId.current || null,
      default_instrument_id: defaultInstrumentId.current || null,
    };
    mutation.mutate(data);
  };

  const [isHospitalSelectorOpen, setIsHospitalSelectorOpen] = useState(false);

  return (
    <Dialog open={open} onClose={onClose}>
      <DialogTitle>Register as healthcare professional</DialogTitle>
      <DialogContent>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "start",
          }}
        >
          <label>
            Name:
            <TextInput
              placeholder="Name"
              onChange={(e) => (name.current = e.target.value)}
            ></TextInput>
          </label>
          <label>
            Country:
            <TextInput
              as="select"
              value={countryId}
              onChange={(e) => setCountryId(e.target.value)}
            >
              {countryQuery.data?.map((e: any) => (
                <option key={e.id} value={e.id}>
                  {e.name}({e.code})
                </option>
              ))}
            </TextInput>
          </label>

          <label>
            Join existing hospital
            <input
              type="radio"
              checked={!createNewHospital}
              onChange={(e) => setCreateNewHospital(!e.target.checked)}
            />
          </label>
          <label>
            Register new hospital
            <input
              type="radio"
              checked={createNewHospital}
              onChange={(e) => setCreateNewHospital(e.target.checked)}
            />
          </label>
          <div style={{ height: "16px" }}></div>

          {createNewHospital ? (
            <div>
              <label>
                Hospital name:
                <TextInput
                  placeholder="Hospital name"
                  onChange={(e) => (hospitalName.current = e.target.value)}
                ></TextInput>
              </label>
              <label>
                Korean name (optional):
                <TextInput
                  placeholder="한글 병원 이름 (선택)"
                  onChange={(e) => (hospitalNameKo.current = e.target.value)}
                ></TextInput>
              </label>
              <label>
                Hospital country:
                <TextInput
                  as="select"
                  value={hospitalCountryId}
                  onChange={(e) => setHospitalCountryId(e.target.value)}
                >
                  {countryQuery.data?.map((e: any) => (
                    <option key={e.id} value={e.id}>
                      {e.name}({e.code})
                    </option>
                  ))}
                </TextInput>
              </label>
            </div>
          ) : null}
          <label>
            Hospital code:
            <TextInput
              value={hospitalCode}
              onChange={(e) => setHospitalCode(e.target.value)}
              pattern="^[a-zA-Z0-9]{1,10}$"
              style={{
                borderColor:
                  (createNewHospital && hospitalId != null) ||
                  (!createNewHospital && hospitalId == null)
                    ? "red"
                    : undefined,
              }}
            ></TextInput>
          </label>
          {!createNewHospital && (
            <PrimaryButton onClick={() => setIsHospitalSelectorOpen(true)}>
              select hospital
            </PrimaryButton>
          )}
          <HospitalSelector
            open={isHospitalSelectorOpen}
            onClose={() => setIsHospitalSelectorOpen(false)}
            onSelect={(hospital) => {
              setHospitalCode(hospital.code);
              setIsHospitalSelectorOpen(false);
            }}
          />
          <label>
            Role:
            <TextInput as="select" onChange={(e) => setRole(e.target.value)}>
              {professionalRoleList.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </TextInput>
          </label>
          <label>
            Default ethnicity(Optional)
            <TextInput
              as="select"
              onChange={(e) => (defaultEthnicityId.current = e.target.value)}
            >
              <option key={""} value={""}>
                (None)
              </option>
              {ethnicityQuery.data?.map((e: any) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </TextInput>
          </label>
          <label>
            Default instrument(Optional)
            <TextInput
              as="select"
              onChange={(e) => (defaultInstrumentId.current = e.target.value)}
            >
              <option key={""} value={""}>
                (None)
              </option>
              {instrumentQuery.data?.map((e: any) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </TextInput>
          </label>
        </div>
      </DialogContent>
      <DialogActions>
        <PrimaryNagativeButton onClick={onClose}>Dismiss</PrimaryNagativeButton>
        <PrimaryButton onClick={handleSubmit}>Confirm</PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}

function PatientRegisterDialog({
  open,
  setOpen,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();

  const ethnicityQuery = useQuery({
    queryKey: ["ethnicity"],
    queryFn: getEthnicityList,
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const mutation = useMutation({
    mutationFn: registerPatient,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patient"] });
      alert("patient added");
      setOpen(false);
    },
    onError: (error: any) => {
      if (error.code === 409) {
        alert("Patient with this registration number already exists.");
      } else {
        alert("An error occured");
      }
    },
  });

  const registration = useRef("");

  const [ethnicityId, setEthnicityId] = useState("");
  const dateOfBirth = useRef("");
  const [isMale, setIsMale] = useState(true);

  const { user } = useContext(UserContext);
  useEffect(() => {
    if (ethnicityQuery.isSuccess) {
      const first = ethnicityQuery.data?.[0];
      setEthnicityId(
        user?.healthcare_professional?.default_ethnicity_id ?? first?.id,
      );
    }
  }, [ethnicityQuery.isSuccess]);
  useEffect(() => {
    if (user?.healthcare_professional?.default_ethnicity_id)
      setEthnicityId(user?.healthcare_professional?.default_ethnicity_id);
  }, [open]);

  const handleSubmit = () => {
    if (!registration.current) {
      alert("Missing field: registraion #");
      return;
    }
    if (!dateOfBirth.current) {
      alert("Missing field: date of birth");
      return;
    }
    const data = {
      registration_number: registration.current,
      ethnicity_id: ethnicityId,
      date_of_birth: dateOfBirth.current,
      sex: (isMale ? "male" : "female") as "male" | "female",
    };
    mutation.mutate(data);
  };

  return (
    <Dialog fullWidth={true} open={open} onClose={() => setOpen(false)}>
      <DialogTitle>Register patient</DialogTitle>
      <DialogContent>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
          }}
        >
          <label>
            Registration #:
            <TextInput
              placeholder="Registration #"
              onChange={(e) => (registration.current = e.target.value)}
            ></TextInput>
          </label>
          <label>
            Ethnicity:
            <TextInput
              as="select"
              value={ethnicityId}
              onChange={(e) => setEthnicityId(e.target.value)}
            >
              {ethnicityQuery.data?.map((e: any) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </TextInput>
          </label>

          <label>
            Date of birth:
            <TextInput
              type="date"
              onChange={(e) => (dateOfBirth.current = e.target.value)}
            />
          </label>
          <label>
            <p>Sex:</p>
            <label>
              male
              <input
                type="radio"
                checked={isMale}
                onClick={() => setIsMale(true)}
              />
            </label>
            <span> </span>
            <label>
              female
              <input
                type="radio"
                checked={!isMale}
                onClick={() => setIsMale(false)}
              />
            </label>
          </label>
        </div>
      </DialogContent>
      <DialogActions>
        <PrimaryNagativeButton onClick={() => setOpen(false)}>
          Dismiss
        </PrimaryNagativeButton>
        <PrimaryButton onClick={handleSubmit}>Confirm</PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}

const GridDiv = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  width: 100%;

  @media (max-width: 1024px) {
    grid-template-columns: repeat(2, 1fr);
  }

  @media ${MOBILE_MEDIA} {
    grid-template-columns: 1fr;
  }
`;

function PatientList({
  search,
  orderBy,
  orderByDirection,
}: {
  search: string;
  orderBy: "created_at" | "registration_number" | "date_of_birth" | "sex";
  orderByDirection: "asc" | "desc";
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const patientQuery = useQuery({
    queryKey: ["patient", orderBy, orderByDirection],
    queryFn: () => getPatients(orderBy, orderByDirection),
  });

  const updatePatientMutation = useMutation({
    mutationFn: updatePatient,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patient"] });
      setEditPatientData(null);
    },
    onError: () => alert("An error occured"),
  });

  const deletePatientMutation = useMutation({
    mutationFn: deletePatient,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patient"] });
      setDeleteTargetPatient(null);
    },
    // 보호자 앱 연동이 걸려 있으면 삭제가 막힌다(409). 예전에는 이것도
    // "An error occured" 로 흘러가, 병원은 왜 안 되는지 알 수 없었다.
    onError: (e) =>
      alert(
        e instanceof HttpError && e.code === 409
          ? "이 환자는 보호자 앱과 연동되어 있어 삭제할 수 없습니다.\n환자의 '연동하기'에서 연동을 해제한 뒤 다시 시도해 주세요."
          : "An error occured",
      ),
  });

  const createPatientDeletionRequestMutation = useMutation({
    mutationFn: createPatientDeletionRequest,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patient", "deleteRequest"] });
      setDeleteTargetPatient(null);
    },
    onError: () => alert("An error occured"),
  });

  const [deleteTargetPatient, setDeleteTargetPatient] = useState<any>();
  const [invitePatient, setInvitePatient] = useState<{
    id: string;
    registration: string;
  } | null>(null);

  const [memoPatient, setMemoPatient] = useState<any>(null);

  const [editPatientData, setEditPatientData] =
    useState<UpdatePatientInput | null>(null);

  const { user } = useContext(UserContext);

  return (
    <>
      <GridDiv>
        {patientQuery.data
          ?.filter(
            (patient: any) =>
              patient.registration_number.includes(search) ||
              // 앞자리 0 무시(001234 ↔ 1234) - 안축장 자동 입력의 환자 연결과 같은 규칙
              (search.trim() !== "" &&
                normalizeRegNo(patient.registration_number).includes(normalizeRegNo(search))) ||
              patient.memo?.toLowerCase().includes(search.toLowerCase()),
          )
          ?.map((patient: any) => (
            <PatientCard
              key={patient.id}
              registration={patient.registration_number}
              dateOfBirth={(patient.date_of_birth ?? "").split("T")[0]}
              sex={patient.sex === "male" ? "M" : patient.sex === "female" ? "F" : ""}
              linked={(patient.appLinkCount ?? 0) > 0}
              memo={patient.memo}
              onMemo={() => setMemoPatient(patient)}
              onClick={() => navigate(`/chart/${patient.id}?edit=true`)}
              onEdit={() => {
                setEditPatientData({
                  id: patient.id,
                  date_of_birth: (patient.date_of_birth ?? "").split("T")[0],
                  sex: patient.sex ?? "",
                });
              }}
              onDelete={() => {
                setDeleteTargetPatient(patient);
              }}
              onInvite={() =>
                setInvitePatient({
                  id: patient.id,
                  registration: patient.registration_number,
                })
              }
            />
          ))}
      </GridDiv>
      {memoPatient != null && (
        <MemoDialog
          patientId={memoPatient.id}
          registration={memoPatient.registration_number}
          memo={memoPatient.memo ?? null}
          onClose={() => setMemoPatient(null)}
        />
      )}
      <LinkInviteDialog
        open={invitePatient != null}
        patientId={invitePatient?.id ?? null}
        registration={invitePatient?.registration}
        canUnlink={user.healthcare_professional?.is_admin === true}
        // 해제하면 목록의 연결고리도 함께 꺼져야 한다. 창만 닫고 아이콘이
        // 초록으로 남으면 해제가 안 된 줄 안다.
        onUnlinked={() => queryClient.invalidateQueries({ queryKey: ["patient"] })}
        onClose={() => setInvitePatient(null)}
      />
      <ConfirmDialog
        title="Confirm deletion"
        content={
          user.healthcare_professional?.is_admin ? (
            <>
              Are you sure you want to delete patient with registration number :
              <br />
              {deleteTargetPatient?.registration_number}
              <br />
              <br />
              All records associated with the patient will be gone forever!
            </>
          ) : (
            <>
              Are you sure you want to request deletion of patient with
              registration number :
              <br />
              {deleteTargetPatient?.registration_number}
              <br />
              <br />
              Hospital admin will review your request and approve it or reject
              it.
            </>
          )
        }
        open={deleteTargetPatient != null}
        onClose={() => setDeleteTargetPatient(null)}
        onConfirm={() => {
          user.healthcare_professional?.is_admin
            ? deletePatientMutation.mutate(deleteTargetPatient.id)
            : createPatientDeletionRequestMutation.mutate(
                deleteTargetPatient.id,
              );
        }}
      />
      {editPatientData != null && (
        <Dialog
          open={true}
          onClose={() => setEditPatientData(null)}
          fullWidth
          maxWidth="sm"
        >
          <DialogTitle>Edit patient</DialogTitle>
          <DialogContent>
            <label>
              Date of birth:
              <TextInput
                type="date"
                value={editPatientData.date_of_birth}
                onChange={(e) =>
                  setEditPatientData({
                    ...editPatientData,
                    date_of_birth: e.target.value,
                  })
                }
              />
            </label>
            <label>
              Sex:
              <TextInput
                as="select"
                value={editPatientData.sex}
                onChange={(e) =>
                  setEditPatientData({
                    ...editPatientData,
                    sex: e.target.value as "male" | "female",
                  })
                }
              >
                {!editPatientData.sex && <option value="">-</option>}
                <option value="male">male</option>
                <option value="female">female</option>
              </TextInput>
            </label>
          </DialogContent>
          <DialogActions>
            <PrimaryNagativeButton onClick={() => setEditPatientData(null)}>
              Cancel
            </PrimaryNagativeButton>
            <PrimaryButton
              // 처방전으로만 등록한 환자는 빈 칸이 있다 - 빈 칸은 보내지 않는다.
              onClick={() =>
                updatePatientMutation.mutate({
                  ...editPatientData,
                  date_of_birth: editPatientData.date_of_birth || undefined,
                  sex: editPatientData.sex || undefined,
                })
              }
            >
              Confirm
            </PrimaryButton>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
}
